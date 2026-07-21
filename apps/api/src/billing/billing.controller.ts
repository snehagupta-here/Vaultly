import { Body, Controller, Get, Headers, HttpCode, Param, Post, RawBodyRequest, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BillingService } from './billing.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}
  @Get('plans') plans() { return this.billing.plans(); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Get('status') status(@CurrentUser() user: AuthenticatedUser) { return this.billing.status(user.userId); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Post('purchases') create(@CurrentUser() user: AuthenticatedUser, @Headers('idempotency-key') key: string | undefined, @Body() dto: CreatePurchaseDto) {
    return this.billing.createPurchase(user.userId, key, dto);
  }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Post('purchases/:id/mock-complete') mock(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.billing.completeMock(user.userId, id);
  }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Post('razorpay/verify') verify(@CurrentUser() user: AuthenticatedUser, @Body() dto: VerifyPaymentDto) {
    return this.billing.verifyRazorpay(user.userId, dto);
  }
  @HttpCode(200) @Post('webhooks/razorpay') webhook(
    @Headers('x-razorpay-event-id') eventId: string,
    @Headers('x-razorpay-signature') signature: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: Record<string, any>,
  ) {
    return this.billing.processRazorpayWebhook(eventId, signature, req.rawBody ?? Buffer.from(JSON.stringify(body)), body);
  }
}
