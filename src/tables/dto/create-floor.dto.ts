import { IsNotEmpty, IsString } from 'class-validator';

export class CreateFloorDto {
  @IsNotEmpty({ message: 'El nombre del piso es obligatorio' })
  @IsString()
  name: string;
}
