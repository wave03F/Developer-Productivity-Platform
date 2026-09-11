import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { v4 as uuid } from 'uuid';
import { User } from './entities/user.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { KafkaProducerService } from '@devflow/kafka';
import { KafkaTopics, JwtPayload } from '@devflow/common';

interface GoogleUser {
  email: string;
  name: string;
  googleId: string;
  avatar?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly kafkaProducer: KafkaProducerService,
  ) {}

  // ─── Register ──────────────────────────────────────────────

  async register(registerDto: RegisterDto) {
    const { email, password, name } = registerDto;

    // Check for existing user
    const existingUser = await this.userRepository.findOne({ where: { email } });
    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    // Hash password
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const user = this.userRepository.create({
      email,
      password: hashedPassword,
      name,
    });

    const savedUser = await this.userRepository.save(user);

    // Generate tokens
    const tokens = await this.generateTokens(savedUser);

    // Update refresh token hash
    await this.updateRefreshTokenHash(savedUser.id, tokens.refreshToken);

    // Emit Kafka event
    await this.kafkaProducer.emit(
      KafkaTopics.USER_CREATED,
      {
        userId: savedUser.id,
        email: savedUser.email,
        name: savedUser.name,
      },
      'auth-service',
    );

    this.logger.log(`User registered: ${savedUser.email}`);

    return {
      user: this.sanitizeUser(savedUser),
      ...tokens,
    };
  }

  // ─── Login ────────────────────────────────────────────────

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    const user = await this.userRepository.findOne({ where: { email } });
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.generateTokens(user);
    await this.updateRefreshTokenHash(user.id, tokens.refreshToken);

    // Emit login event
    await this.kafkaProducer.emit(
      KafkaTopics.USER_LOGIN,
      {
        userId: user.id,
        email: user.email,
        timestamp: new Date().toISOString(),
      },
      'auth-service',
    );

    this.logger.log(`User logged in: ${user.email}`);

    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  // ─── Token Refresh ────────────────────────────────────────

  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET', 'devflow-refresh-secret'),
      });

      const user = await this.userRepository.findOne({ where: { id: payload.sub } });
      if (!user || !user.refreshToken) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      // Verify the token matches stored hash
      const isValid = await bcrypt.compare(refreshToken, user.refreshToken);
      if (!isValid) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const tokens = await this.generateTokens(user);
      await this.updateRefreshTokenHash(user.id, tokens.refreshToken);

      return tokens;
    } catch (error) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  // ─── Logout ────────────────────────────────────────────────

  async logout(userId: string) {
    await this.userRepository.update(userId, { refreshToken: null });
    return { message: 'Logged out successfully' };
  }

  // ─── Profile ──────────────────────────────────────────────

  async getProfile(userId: string) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.sanitizeUser(user);
  }

  // ─── Password Reset ──────────────────────────────────────

  async requestPasswordReset(email: string) {
    const user = await this.userRepository.findOne({ where: { email } });
    if (!user) {
      // Don't reveal whether email exists
      return { message: 'If this email exists, a reset link has been sent' };
    }

    const resetToken = uuid();
    const resetExpires = new Date(Date.now() + 3600000); // 1 hour

    await this.userRepository.update(user.id, {
      resetPasswordToken: resetToken,
      resetPasswordExpires: resetExpires,
    });

    // Build a self-contained reset link the notification service can deliver
    // directly. The raw token is embedded in the URL rather than exposed as a
    // standalone credential in notification copy.
    const frontendUrl = this.configService
      .get<string>('FRONTEND_URL', 'http://localhost:3000')
      .replace(/\/+$/, '');
    const resetLink = `${frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

    // Publish an event so the notification service can deliver the reset link.
    // The link (not a bare token) is carried in the event payload rather than logged.
    await this.kafkaProducer.emit(
      KafkaTopics.PASSWORD_RESET_REQUESTED,
      {
        userId: user.id,
        email: user.email,
        name: user.name,
        resetLink,
        expiresAt: resetExpires.toISOString(),
      },
      'auth-service',
    );

    this.logger.log(`Password reset requested for: ${email}`);

    return { message: 'If this email exists, a reset link has been sent' };
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await this.userRepository.findOne({
      where: { resetPasswordToken: token },
    });

    if (!user || !user.resetPasswordExpires || user.resetPasswordExpires < new Date()) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }

    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await this.userRepository.update(user.id, {
      password: hashedPassword,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      refreshToken: null, // Invalidate all sessions
    });

    return { message: 'Password reset successfully' };
  }

  // ─── Google OAuth ─────────────────────────────────────────

  async googleLogin(googleUser: GoogleUser) {
    const { email, name, googleId, avatar } = googleUser;

    let user = await this.userRepository.findOne({ where: { email } });

    if (!user) {
      user = this.userRepository.create({
        email,
        name,
        googleId,
        avatar,
        password: '', // No password for OAuth users
      });
      user = await this.userRepository.save(user);

      await this.kafkaProducer.emit(
        KafkaTopics.USER_CREATED,
        { userId: user.id, email, name, provider: 'google' },
        'auth-service',
      );
    } else if (!user.googleId) {
      // Link Google account to existing user
      await this.userRepository.update(user.id, { googleId, avatar });
    }

    const tokens = await this.generateTokens(user);
    await this.updateRefreshTokenHash(user.id, tokens.refreshToken);

    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  // ─── Validation (used by JWT strategy) ────────────────────

  async validateUserById(userId: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id: userId } });
  }

  // ─── Helpers ──────────────────────────────────────────────

  private async generateTokens(user: User) {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(
        { sub: user.id },
        {
          secret: this.configService.get<string>('JWT_REFRESH_SECRET', 'devflow-refresh-secret'),
          expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRATION', '7d'),
        },
      ),
    ]);

    return { accessToken, refreshToken };
  }

  private async updateRefreshTokenHash(userId: string, refreshToken: string) {
    const hash = await bcrypt.hash(refreshToken, 10);
    await this.userRepository.update(userId, { refreshToken: hash });
  }

  private sanitizeUser(user: User) {
    const { password, refreshToken, resetPasswordToken, resetPasswordExpires, ...result } = user;
    return result;
  }
}
