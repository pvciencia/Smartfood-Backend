import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateSupplyDto {
  @IsNotEmpty({ message: 'El nombre del insumo es obligatorio' })
  @IsString()
  name: string;

  @IsNotEmpty({ message: 'La unidad de medida es obligatoria' })
  @IsString()
  unit: string;

  @IsInt({ message: 'La categoría es obligatoria' })
  categoryId: number;

  @IsNumber({}, { message: 'El stock inicial debe ser un número válido' })
  @Min(0, { message: 'El stock no puede ser negativo' })
  stock: number;

  @IsOptional()
  @IsNumber()
  minStock?: number;
}
