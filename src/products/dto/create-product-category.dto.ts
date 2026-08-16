import { IsNotEmpty, IsString } from 'class-validator';

export class CreateProductCategoryDto {
  @IsNotEmpty({ message: 'El nombre de la categoría es obligatorio' })
  @IsString()
  name: string;
}
