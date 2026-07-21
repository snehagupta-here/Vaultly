import { IsInt, IsOptional, Max, Min } from 'class-validator';
export class UpdateSettingsDto {
  @IsOptional() @IsInt() @Min(1) @Max(120) autoLockMinutes?: number;
  @IsOptional() @IsInt() @Min(5) @Max(300) clipboardClearSeconds?: number;
}
