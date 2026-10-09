import { IsNumber, Min } from 'class-validator';

export class RestockSupplyDto {
  @IsNumber({}, { message: 'La cantidad a reabastecer debe ser un número' })
  @Min(0.01, { message: 'La cantidad debe ser mayor a 0' })
  amount: number;
}
