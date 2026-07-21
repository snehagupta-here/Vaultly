import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Max, Min, MinLength } from 'class-validator';
export class InitializeVaultDto {
  @ApiProperty() @IsString() @MinLength(20) encryptedVaultKey!: string;
  @ApiProperty() @IsString() @MinLength(8) vaultKeyIv!: string;
  @ApiProperty() @IsString() @MinLength(8) kdfSalt!: string;
  @ApiProperty({ default: 310000 }) @IsInt() @Min(100000) @Max(2000000) kdfIterations!: number;
}
