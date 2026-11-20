import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaymentMethod } from '@prisma/client';

export class CloseTablePaymentItemDto {
  @IsEnum(PaymentMethod, { message: 'Método de pago inválido' })
  method: PaymentMethod;

  @IsNumber()
  amount: number;

  @IsOptional()
  @IsNumber()
  receivedAmount?: number;

  @IsOptional()
  @IsNumber()
  changeAmount?: number;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsString()
  securityCode?: string;

  @IsOptional()
  @IsString()
  operationDate?: string;

  @IsOptional()
  @IsString()
  paidAt?: string;
}

export class CloseTableDto {
  @IsOptional()
  @IsEnum(PaymentMethod, { message: 'Método de pago inválido' })
  method?: PaymentMethod;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsString()
  securityCode?: string;

  @IsOptional()
  @IsString()
  operationDate?: string;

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
  @ValidateNested({ each: true })
  @Type(() => CloseTablePaymentItemDto)
  payments?: CloseTablePaymentItemDto[];

  @IsOptional()
  @IsArray()
  lines?: {
    productId?: number;
    productName: string;
    unitPrice: number;
    quantity: number;
    notes?: string;
  }[];

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerDni?: string;

  @IsOptional()
  @IsNumber()
  customerId?: number;
}
