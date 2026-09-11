import { ApiResponseDto } from './api-response.dto';

describe('ApiResponseDto', () => {
  it('success() wraps data with success=true and a timestamp', () => {
    const res = ApiResponseDto.success({ id: 1 }, 'Created');

    expect(res.success).toBe(true);
    expect(res.message).toBe('Created');
    expect(res.data).toEqual({ id: 1 });
    expect(typeof res.timestamp).toBe('string');
    expect(Number.isNaN(Date.parse(res.timestamp))).toBe(false);
  });

  it('success() defaults the message to "Success"', () => {
    expect(ApiResponseDto.success(42).message).toBe('Success');
  });

  it('error() produces success=false with null data and an optional path', () => {
    const res = ApiResponseDto.error('Boom', '/api/x');

    expect(res.success).toBe(false);
    expect(res.message).toBe('Boom');
    expect(res.data).toBeNull();
    expect(res.path).toBe('/api/x');
  });
});
