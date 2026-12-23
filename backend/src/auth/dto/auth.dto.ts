import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
export class RegisterDto {
  @IsEmail() email: string;
  @IsString() @MinLength(10) @MaxLength(128) password: string;
  @IsString() @MinLength(1) @MaxLength(80) name: string;
}
export class LoginDto {
  @IsEmail() email: string;
  @IsString() password: string;
}
export class RefreshDto { @IsString() refreshToken: string; }

export class ForgotDto { @IsEmail() email: string; }
export class ResetDto {
  @IsString() @MinLength(20) @MaxLength(200) token: string;
  @IsString() @MinLength(10) @MaxLength(128) password: string;
}
