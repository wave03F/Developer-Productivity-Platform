export class ApiResponseDto<T = unknown> {
  success!: boolean;
  message!: string;
  data?: T;
  timestamp!: string;
  path?: string;

  constructor(partial: Partial<ApiResponseDto<T>>) {
    Object.assign(this, partial);
    this.timestamp = new Date().toISOString();
  }

  static success<T>(data: T, message = 'Success'): ApiResponseDto<T> {
    return new ApiResponseDto<T>({
      success: true,
      message,
      data,
    });
  }

  static error(message: string, path?: string): ApiResponseDto<null> {
    return new ApiResponseDto<null>({
      success: false,
      message,
      data: null,
      path,
    });
  }
}
