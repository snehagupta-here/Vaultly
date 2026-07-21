import { ConflictException, HttpException, HttpStatus, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { OutboxService } from '../outbox/outbox.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import type { RefreshTokenPayload } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly outbox: OutboxService,
  ) {}

  async register(dto: RegisterDto, context: { userAgent?: string; ipAddress?: string }) {
    await this.limit(`auth:register:${context.ipAddress ?? 'unknown'}`, 5);
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email is already registered');
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email, passwordHash }, select: { id: true, email: true } });
      await tx.creditBalance.create({ data: { userId: created.id, totalCredits: 5, remainingCredits: 5 } });
      await tx.auditLog.create({ data: { userId: created.id, action: 'user.registered', entityType: 'User', entityId: created.id } });
      await this.outbox.enqueue({ eventType: 'user.registered', aggregateType: 'User', aggregateId: created.id, userId: created.id, payload: { userId: created.id } }, tx);
      return created;
    });
    return this.createSession(user, context);
  }

  async login(dto: LoginDto, context: { userAgent?: string; ipAddress?: string }) {
    const email = dto.email.trim().toLowerCase();
    await this.limit(`auth:login:${context.ipAddress ?? 'unknown'}:${email}`, 10);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) throw new UnauthorizedException('Invalid email or password');
    return this.createSession({ id: user.id, email: user.email }, context);
  }

  async refresh(rawToken: string | undefined) {
    if (!rawToken) throw new UnauthorizedException('Refresh token is missing');
    let payload: RefreshTokenPayload;
    try { payload = await this.jwt.verifyAsync<RefreshTokenPayload>(rawToken, { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') }); }
    catch { throw new UnauthorizedException('Refresh token is invalid'); }
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sessionId },
      include: { user: { select: { id: true, email: true, vault: { select: { id: true } } } } },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) throw new UnauthorizedException('Session has expired');
    if (!(await argon2.verify(session.refreshTokenHash, rawToken))) {
      await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    await this.prisma.session.update({ where: { id: session.id }, data: { lastActiveAt: new Date() } });
    return {
      accessToken: await this.signAccessToken(session.user.id, session.user.email, session.id),
      user: { id: session.user.id, email: session.user.email },
      vaultInitialized: Boolean(session.user.vault),
    };
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) return;
    try {
      const payload = await this.jwt.verifyAsync<RefreshTokenPayload>(rawToken, { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') });
      await this.prisma.session.updateMany({ where: { id: payload.sessionId, userId: payload.sub, revokedAt: null }, data: { revokedAt: new Date() } });
    } catch { return; }
  }

  listSessions(userId: string, currentSessionId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastActiveAt: true, expiresAt: true },
      orderBy: { lastActiveAt: 'desc' },
    }).then((sessions) => sessions.map((session) => ({ ...session, current: session.id === currentSessionId })));
  }

  async revokeSession(userId: string, currentSessionId: string, sessionId: string) {
    if (sessionId === currentSessionId) throw new ConflictException('Use sign out to revoke the current session');
    const result = await this.prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!result.count) throw new NotFoundException('Session not found');
  }

  revokeOtherSessions(userId: string, currentSessionId: string) {
    return this.prisma.session.updateMany({ where: { userId, id: { not: currentSessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await argon2.verify(user.passwordHash, dto.currentPassword))) throw new UnauthorizedException('Current password is incorrect');
    const passwordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.auditLog.create({ data: { userId, action: 'account.password.changed', entityType: 'User', entityId: userId } }),
    ]);
  }

  private async createSession(user: { id: string; email: string }, context: { userAgent?: string; ipAddress?: string }) {
    const days = Math.max(1, Number(this.config.get<string>('JWT_REFRESH_TTL_DAYS', '30')) || 30);
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const session = await this.prisma.session.create({ data: { userId: user.id, refreshTokenHash: 'pending', expiresAt, userAgent: context.userAgent, ipAddress: context.ipAddress } });
    const refreshToken = await this.jwt.signAsync({ sub: user.id, sessionId: session.id } satisfies RefreshTokenPayload, { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'), expiresIn: `${days}d` });
    await this.prisma.session.update({ where: { id: session.id }, data: { refreshTokenHash: await argon2.hash(refreshToken, { type: argon2.argon2id }) } });
    const vault = await this.prisma.vault.findUnique({ where: { userId: user.id }, select: { id: true } });
    return { accessToken: await this.signAccessToken(user.id, user.email, session.id), refreshToken, user, vaultInitialized: Boolean(vault) };
  }

  private signAccessToken(userId: string, email: string, sessionId: string) {
    return this.jwt.signAsync({ sub: userId, email, sessionId }, { secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: this.config.get<string>('JWT_ACCESS_TTL', '15m') as never });
  }

  private async limit(key: string, max: number) {
    const result = await this.redis.consumeFixedWindow(key, max, 60_000);
    if (!result.allowed) throw new HttpException(`Too many attempts. Retry in ${Math.ceil(result.retryAfterMs / 1000)} seconds.`, HttpStatus.TOO_MANY_REQUESTS);
  }
}
