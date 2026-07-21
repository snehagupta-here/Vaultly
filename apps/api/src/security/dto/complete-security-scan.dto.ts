import { ArrayMaxSize, IsArray, IsInt, IsString, Max, Min } from 'class-validator';

export class CompleteSecurityScanDto {
  @IsInt() @Min(0) @Max(10_000) weakCount!: number;
  @IsInt() @Min(0) @Max(10_000) reusedCount!: number;
  @IsInt() @Min(0) @Max(10_000) oldCount!: number;
  @IsInt() @Min(0) @Max(10_000) compromisedCount!: number;
  @IsInt() @Min(0) @Max(100) score!: number;
  @IsArray() @ArrayMaxSize(10_000) @IsString({ each: true }) compromisedItemIds!: string[];
}
