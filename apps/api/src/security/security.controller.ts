import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CompleteSecurityScanDto } from './dto/complete-security-scan.dto';
import { CreateSecurityScanDto } from './dto/create-security-scan.dto';
import { SecurityService } from './security.service';

@ApiTags('security')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('security')
export class SecurityController {
  constructor(private readonly security: SecurityService) {}

  @Post('scans') create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSecurityScanDto) {
    return this.security.createScan(user.userId, dto);
  }
  @Get('scans') list(@CurrentUser() user: AuthenticatedUser) { return this.security.listScans(user.userId); }
  @Get('scans/:id') get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.security.getScan(user.userId, id); }
  @Post('scans/:id/complete') complete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: CompleteSecurityScanDto) {
    return this.security.completeScan(user.userId, id, dto);
  }
  @Get('overview') overview(@CurrentUser() user: AuthenticatedUser) { return this.security.overview(user.userId); }
}
