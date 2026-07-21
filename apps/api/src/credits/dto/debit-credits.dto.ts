import { IsInt, IsString, Max, Min } from 'class-validator';
export class DebitCreditsDto {
  @IsInt() @Min(1) @Max(10_000) amount!: number;
  @IsString() referenceType!: string;
  @IsString() referenceId!: string;
}
