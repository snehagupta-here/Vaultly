import { Body, Controller, Get, Headers, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreditsService } from './credits.service';
import { DebitCreditsDto } from './dto/debit-credits.dto';
@ApiTags('credits') @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Controller('credits')
export class CreditsController {
  constructor(private readonly credits: CreditsService) {}
  @Get() ledger(@CurrentUser() user: AuthenticatedUser) { return this.credits.ledger(user.userId); }
  @Post('debits') debit(@CurrentUser() user: AuthenticatedUser, @Headers('idempotency-key') key: string | undefined, @Body() dto: DebitCreditsDto) {
    return this.credits.debit(user.userId, key, dto);
  }
}
