import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { DailyShift } from '@prisma/client';

export class ToggleSpecialDto {
  @IsBoolean()
  isDailySpecial: boolean;

  @IsOptional()
  @IsEnum(DailyShift)
  dailyShift?: DailyShift;

  @IsOptional()
  @IsBoolean()
  isDailyExtra?: boolean;
}
