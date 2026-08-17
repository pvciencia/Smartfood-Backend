import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateProductCategoryDto {
  @IsNotEmpty({ message: 'El nombre de la categoría es obligatorio' })
  @IsString()
  name: string;

  @IsOptional()
  @IsBoolean()
  isDishCategory?: boolean;

  @IsOptional()
  @IsBoolean()
  isBodega?: boolean;
}
