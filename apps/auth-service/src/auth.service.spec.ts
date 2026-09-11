import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, ConflictException } from '@nestjs/common';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, UserRole } from '@devflow/common';
import { AuthService } from './auth.service';
import { User } from './entities/user.entity';

jest.mock('bcrypt');

const mockedBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;

describe('AuthService', () => {
  let service: AuthService;
  let userRepository: jest.Mocked<Repository<User>>;
  let jwtService: jest.Mocked<JwtService>;
  let kafkaProducer: jest.Mocked<KafkaProducerService>;

  const buildUser = (overrides: Partial<User> = {}): User =>
    ({
      id: 'user-1',
      email: 'john@devflow.io',
      password: 'hashed-password',
      name: 'John Doe',
      avatar: '',
      role: UserRole.MEMBER,
      googleId: '',
      refreshToken: 'stored-refresh-hash',
      resetPasswordToken: null,
      resetPasswordExpires: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    }) as User;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
            update: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            signAsync: jest.fn(),
            verify: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: { get: jest.fn((_key: string, def?: unknown) => def) },
        },
        {
          provide: KafkaProducerService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get(AuthService);
    userRepository = module.get(getRepositoryToken(User));
    jwtService = module.get(JwtService);
    kafkaProducer = module.get(KafkaProducerService);

    // Deterministic token + hash behavior for all tests.
    jwtService.signAsync.mockImplementation(async (payload: object) =>
      'sub' in payload && Object.keys(payload).length === 1
        ? 'refresh-token'
        : 'access-token',
    );
    mockedBcrypt.genSalt.mockResolvedValue('salt' as never);
    mockedBcrypt.hash.mockResolvedValue('hashed-value' as never);
    mockedBcrypt.compare.mockResolvedValue(true as never);
  });

  afterEach(() => jest.clearAllMocks());

  describe('register', () => {
    it('creates a new user, issues tokens, and emits USER_CREATED', async () => {
      userRepository.findOne.mockResolvedValue(null);
      const created = buildUser({ refreshToken: null });
      userRepository.create.mockReturnValue(created);
      userRepository.save.mockResolvedValue(buildUser());

      const result = await service.register({
        email: 'john@devflow.io',
        password: 'SecureP@ss123',
        name: 'John Doe',
      });

      expect(result.accessToken).toBe('access-token');
      expect(result.refreshToken).toBe('refresh-token');
      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.USER_CREATED,
        expect.objectContaining({ email: 'john@devflow.io' }),
        'auth-service',
      );
      // Sensitive fields must be stripped from the returned user.
      expect(result.user).not.toHaveProperty('password');
      expect(result.user).not.toHaveProperty('refreshToken');
    });

    it('throws ConflictException when the email already exists', async () => {
      userRepository.findOne.mockResolvedValue(buildUser());

      await expect(
        service.register({ email: 'john@devflow.io', password: 'x', name: 'John' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(userRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('returns tokens for valid credentials and emits USER_LOGIN', async () => {
      userRepository.findOne.mockResolvedValue(buildUser());
      mockedBcrypt.compare.mockResolvedValue(true as never);

      const result = await service.login({
        email: 'john@devflow.io',
        password: 'SecureP@ss123',
      });

      expect(result.accessToken).toBe('access-token');
      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.USER_LOGIN,
        expect.objectContaining({ userId: 'user-1' }),
        'auth-service',
      );
    });

    it('throws UnauthorizedException for an unknown user', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@devflow.io', password: 'x' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('throws UnauthorizedException when the password is wrong', async () => {
      userRepository.findOne.mockResolvedValue(buildUser());
      mockedBcrypt.compare.mockResolvedValue(false as never);

      await expect(
        service.login({ email: 'john@devflow.io', password: 'wrong' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('refreshToken', () => {
    it('issues new tokens when the refresh token matches the stored hash', async () => {
      jwtService.verify.mockReturnValue({ sub: 'user-1' } as never);
      userRepository.findOne.mockResolvedValue(buildUser());
      mockedBcrypt.compare.mockResolvedValue(true as never);

      const result = await service.refreshToken('valid-refresh');

      expect(result.accessToken).toBe('access-token');
      expect(result.refreshToken).toBe('refresh-token');
    });

    it('throws UnauthorizedException when the stored hash does not match', async () => {
      jwtService.verify.mockReturnValue({ sub: 'user-1' } as never);
      userRepository.findOne.mockResolvedValue(buildUser());
      mockedBcrypt.compare.mockResolvedValue(false as never);

      await expect(service.refreshToken('tampered')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('throws UnauthorizedException when the user has no stored refresh token', async () => {
      jwtService.verify.mockReturnValue({ sub: 'user-1' } as never);
      userRepository.findOne.mockResolvedValue(buildUser({ refreshToken: null }));

      await expect(service.refreshToken('any')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('clears the stored refresh token', async () => {
      userRepository.update.mockResolvedValue({} as never);

      const result = await service.logout('user-1');

      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        refreshToken: null,
      });
      expect(result).toEqual({ message: 'Logged out successfully' });
    });
  });

  describe('requestPasswordReset', () => {
    it('stores a reset token and emits PASSWORD_RESET_REQUESTED instead of logging the token', async () => {
      const user = buildUser();
      userRepository.findOne.mockResolvedValue(user);
      userRepository.update.mockResolvedValue({} as never);

      const result = await service.requestPasswordReset(user.email);

      // A reset token + expiry are persisted for the user.
      expect(userRepository.update).toHaveBeenCalledWith(
        user.id,
        expect.objectContaining({
          resetPasswordToken: expect.any(String),
          resetPasswordExpires: expect.any(Date),
        }),
      );

      // A reset link (not a bare token) is delivered via a Kafka event, not logged.
      expect(kafkaProducer.emit).toHaveBeenCalledWith(
        KafkaTopics.PASSWORD_RESET_REQUESTED,
        expect.objectContaining({
          userId: user.id,
          email: user.email,
          resetLink: expect.stringContaining('/reset-password?token='),
          expiresAt: expect.any(String),
        }),
        'auth-service',
      );

      // The reset link embeds exactly the token persisted for the user.
      const persistedToken = (userRepository.update.mock.calls[0][1] as {
        resetPasswordToken: string;
      }).resetPasswordToken;
      const emittedLink = (kafkaProducer.emit.mock.calls[0][1] as {
        resetLink: string;
      }).resetLink;
      expect(emittedLink).toContain(
        `token=${encodeURIComponent(persistedToken)}`,
      );
      // The bare token must not be emitted as a standalone field.
      expect(kafkaProducer.emit.mock.calls[0][1]).not.toHaveProperty('resetToken');

      expect(result).toEqual({
        message: 'If this email exists, a reset link has been sent',
      });
    });

    it('does not emit an event or reveal existence when the email is unknown', async () => {
      userRepository.findOne.mockResolvedValue(null);

      const result = await service.requestPasswordReset('nobody@devflow.io');

      expect(userRepository.update).not.toHaveBeenCalled();
      expect(kafkaProducer.emit).not.toHaveBeenCalled();
      expect(result).toEqual({
        message: 'If this email exists, a reset link has been sent',
      });
    });
  });
});
