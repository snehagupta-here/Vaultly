import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';
export class CreateVaultItemDto {
  @ApiProperty() @IsString() @MinLength(20) encryptedPayload!: string;
  @ApiProperty() @IsString() @MinLength(8) iv!: string;
}
