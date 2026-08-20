import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DailyShift } from '@prisma/client';

export class ComboItemDto {
  @IsInt({ message: 'El ID del producto es obligatorio' })
  productId: number;

  @IsInt({ message: 'La cantidad debe ser un entero' })
  @Min(1, { message: 'La cantidad mínima es 1' })
  quantity: number;
}

export class CreateComboDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsNumber({}, { message: 'El precio debe ser un número válido' })
  @Min(0, { message: 'El precio no puede ser negativo' })
  price: number;

  @IsOptional()
  @IsInt({ message: 'La categoría debe ser un ID válido' })
  categoryId?: number;

  @IsArray({ message: 'Los items del combo deben ser un array' })
  @ArrayMinSize(1, { message: 'El combo debe tener al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => ComboItemDto)
  items: ComboItemDto[];

  @IsOptional()
  @IsBoolean()
  isDailySpecial?: boolean;

  @IsOptional()
  @IsEnum(DailyShift)
  dailyShift?: DailyShift;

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
