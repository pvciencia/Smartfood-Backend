import { IsEnum, IsNumber, IsOptional, IsString, IsArray } from 'class-validator';
import { PaymentMethod } from '@prisma/client';

export class CloseTableDto {
  @IsEnum(PaymentMethod, { message: 'Método de pago inválido' })
  method: PaymentMethod;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsString()
  securityCode?: string;

  @IsOptional()
  @IsString()
  comprobanteUrl?: string;

  @IsOptional()
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsNumber()
  receivedAmount?: number;

  @IsOptional()
  @IsNumber()
  changeAmount?: number;

  @IsOptional()
  @IsArray()
  lines?: {
    productId?: number;
    productName: string;
    unitPrice: number;
    quantity: number;
    notes?: string;
  }[];
}
