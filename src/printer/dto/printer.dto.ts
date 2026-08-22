import { IsArray, IsNumber, IsOptional, IsString } from 'class-validator';

export class ComandaLineDto {
  @IsNumber()
  qty: number;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  dishEntry?: string;

  @IsOptional()
  @IsString()
  dishMain?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class PrintComandaDto {
  @IsString()
  tableLabel: string;

  @IsNumber()
  roundNumber: number;

  @IsOptional()
  @IsNumber()
  comandaNum?: number;

  @IsString()
  waiter: string;

  @IsOptional()
  @IsString()
  sentAt?: string;

  @IsArray()
  lines: ComandaLineDto[];
}

export class TicketLineDto {
  @IsString()
  productName: string;

  @IsNumber()
  quantity: number;

  @IsNumber()
  unitPrice: number;

  @IsNumber()
  subtotal: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class PrintPaymentDetailDto {
  @IsString()
  method: string;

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
}

export class PrintTicketDto {
  @IsString()
  tableLabel: string;

  @IsString()
  closedAt: string;

  @IsNumber()
  totalAmount: number;

  @IsString()
  waiterName: string;

  @IsString()
  cashierName: string;

  @IsOptional()
  payment?: {
    method: string;
    amount: number;
    receivedAmount?: number;
    changeAmount?: number;
    reference?: string;
    securityCode?: string;
    operationDate?: string;
  };

  @IsOptional()
  @IsArray()
  payments?: PrintPaymentDetailDto[];

  @IsArray()
  lines: TicketLineDto[];
}

export class UpdatePrinterConfigDto {
  @IsString()
  ip: string;

  @IsNumber()
  port: number;

  @IsOptional()
  @IsNumber()
  paperWidth?: number; // 80 or 58
}
