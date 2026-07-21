import { IsNotEmpty, IsString } from 'class-validator';

export class VerifyPaymentDto {
  @IsString()
  @IsNotEmpty()
  purchaseId!: string;

  @IsString()
  @IsNotEmpty()
  providerOrderId!: string;

  @IsString()
  @IsNotEmpty()
  providerPaymentId!: string;

  @IsString()
  @IsNotEmpty()
  signature!: string;
}
