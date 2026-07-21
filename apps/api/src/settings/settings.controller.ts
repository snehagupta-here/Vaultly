import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';
@ApiTags('settings') @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Controller('settings')
export class SettingsController {
  constructor(private readonly prisma: PrismaService) {}
  @Get() get(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: user.userId }, select: { autoLockMinutes: true, clipboardClearSeconds: true } });
  }
  @Patch() update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateSettingsDto) {
    return this.prisma.user.update({ where: { id: user.userId }, data: dto, select: { autoLockMinutes: true, clipboardClearSeconds: true } });
  }
}
