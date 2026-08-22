import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { DailyShift, DishType } from '@prisma/client';

export class CreateProductDto {
  @IsNotEmpty({ message: 'El nombre del producto es obligatorio' })
  @IsString()
  name: string;

  @IsNumber({}, { message: 'El precio debe ser un número válido' })
  @Min(0, { message: 'El precio no puede ser negativo' })
  price: number;

  @IsInt({ message: 'La categoría es obligatoria' })
  categoryId: number;

  @IsOptional()
  @IsBoolean()
  isDailySpecial?: boolean;

  @IsOptional()
  @IsBoolean()
  isDailyExtra?: boolean;

  @IsOptional()
  @IsEnum(DailyShift)
  dailyShift?: DailyShift;

  @IsOptional()
  @IsEnum(DishType)
  dishType?: DishType;

  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsBoolean()
  isSoldOut?: boolean;

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;
}
