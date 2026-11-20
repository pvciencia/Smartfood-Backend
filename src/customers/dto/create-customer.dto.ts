import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCustomerDto {
  @IsNotEmpty({ message: 'El DNI o RUC es obligatorio' })
  @IsString()
  dni: string;

  @IsNotEmpty({ message: 'El nombre o razón social es obligatorio' })
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  email?: string;
}
