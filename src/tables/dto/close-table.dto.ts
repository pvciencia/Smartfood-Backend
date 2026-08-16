import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaymentMethod } from '@prisma/client';

export class CloseTableDto {
  @IsEnum(PaymentMethod, { message: 'Método de pago inválido' })
  method: PaymentMethod;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsString()
  comprobanteUrl?: string;
}
