import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { ForgotDto, LoginDto, RefreshDto, RegisterDto, ResetDto } from './dto/auth.dto';
import { JwtAuthGuard } from './jwt.strategy';
import { PasswordResetService } from './password-reset.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private reset: PasswordResetService) {}
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('register') register(@Body() d: RegisterDto) { return this.auth.register(d); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('login') login(@Body() d: LoginDto) { return this.auth.login(d); }
  @HttpCode(200) @Post('refresh') refresh(@Body() d: RefreshDto) { return this.auth.refresh(d.refreshToken); }
  @HttpCode(200) @Post('logout') logout(@Body() d: RefreshDto) { return this.auth.logout(d.refreshToken); }
  @UseGuards(JwtAuthGuard) @Get('me') me(@Req() req: any) { return this.auth.me(req.user.userId); }

  @Throttle({ default: { limit: 3, ttl: 60_000 } }) @HttpCode(200) @Post('forgot-password')
  async forgot(@Body() d: ForgotDto) { await this.reset.request(d.email); return { ok: true, message: 'If an account exists for that email, a reset link is on its way.' }; }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('reset-password')
  async doReset(@Body() d: ResetDto) { await this.reset.reset(d.token, d.password); return { ok: true }; }
}
