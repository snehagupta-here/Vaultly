import { IsEnum, IsString } from 'class-validator';
import { PaymentProvider } from '@prisma/client';
export class CreatePurchaseDto {
  @IsString() planCode!: string;
  @IsEnum(PaymentProvider) provider: PaymentProvider = PaymentProvider.MOCK;
}
