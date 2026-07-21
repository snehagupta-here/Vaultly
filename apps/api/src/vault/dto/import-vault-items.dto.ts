import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
class ImportVaultItemDto {
  @IsString() encryptedPayload!: string;
  @IsString() iv!: string;
  @IsOptional() @IsInt() @Min(1) version?: number;
}
export class ImportVaultItemsDto {
  @IsArray() @ArrayMaxSize(5000) @ValidateNested({ each: true }) @Type(() => ImportVaultItemDto)
  items!: ImportVaultItemDto[];
}
