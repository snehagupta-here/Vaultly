import { IsInt, IsString, Max, Min } from 'class-validator';
export class UpdateVaultKeyDto {
  @IsString() encryptedVaultKey!: string;
  @IsString() vaultKeyIv!: string;
  @IsString() kdfSalt!: string;
  @IsInt() @Min(100000) @Max(2000000) kdfIterations!: number;
}
