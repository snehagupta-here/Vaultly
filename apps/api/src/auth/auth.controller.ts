import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import type { AuthenticatedUser } from './auth.types';
import { JwtAuthGuard } from './jwt-auth.guard';
const REFRESH_COOKIE = 'vaultly_refresh';

@ApiTags('auth') @Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly prisma: PrismaService) {}
  @Post('register') async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.register(dto, { userAgent: req.get('user-agent'), ipAddress: req.ip }); this.setRefreshCookie(res, result.refreshToken); const { refreshToken: _, ...response } = result; return response;
  }
  @HttpCode(200) @Post('login') async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, { userAgent: req.get('user-agent'), ipAddress: req.ip }); this.setRefreshCookie(res, result.refreshToken); const { refreshToken: _, ...response } = result; return response;
  }
  @HttpCode(200) @Post('refresh') refresh(@Req() req: Request) { return this.auth.refresh(req.cookies?.[REFRESH_COOKIE] as string | undefined); }
  @HttpCode(204) @Post('logout') async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) { await this.auth.logout(req.cookies?.[REFRESH_COOKIE] as string | undefined); res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' }); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Get('me') me(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: user.userId }, select: { id: true, email: true, createdAt: true, autoLockMinutes: true, clipboardClearSeconds: true, vault: { select: { id: true } } } });
  }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Get('sessions') sessions(@CurrentUser() user: AuthenticatedUser) { return this.auth.listSessions(user.userId, user.sessionId); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @HttpCode(204) @Delete('sessions/:id') async revoke(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { await this.auth.revokeSession(user.userId, user.sessionId, id); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Post('sessions/revoke-others') revokeOthers(@CurrentUser() user: AuthenticatedUser) { return this.auth.revokeOtherSessions(user.userId, user.sessionId); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @HttpCode(204) @Post('change-password') async changePassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangePasswordDto, @Res({ passthrough: true }) res: Response) { await this.auth.changePassword(user.userId, dto); res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' }); }
  private setRefreshCookie(res: Response, token: string) { res.cookie(REFRESH_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/auth', maxAge: 30 * 24 * 60 * 60 * 1000 }); }
}
