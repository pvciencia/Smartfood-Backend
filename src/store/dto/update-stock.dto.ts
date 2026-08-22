import { IsNumber } from 'class-validator';

export class UpdateStockDto {
  @IsNumber(
    {},
    { message: 'La diferencia de stock (delta) debe ser un número' },
  )
  delta: number;
}
