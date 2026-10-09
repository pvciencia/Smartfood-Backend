import { IsInt, IsNotEmpty, IsString } from 'class-validator';

export class CreateTableDto {
  @IsNotEmpty({ message: 'El número o etiqueta de la mesa es obligatorio' })
  @IsString()
  label: string;

  @IsNotEmpty({ message: 'El id del piso es obligatorio' })
  @IsInt()
  floorId: number;
}
