import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Min, MinLength } from 'class-validator';
export class UpdateVaultItemDto {
  @ApiProperty() @IsString() @MinLength(20) encryptedPayload!: string;
  @ApiProperty() @IsString() @MinLength(8) iv!: string;
  @ApiProperty() @IsInt() @Min(1) expectedVersion!: number;
}
