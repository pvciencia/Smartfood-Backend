import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class OrderLineItemDto {
  @IsInt()
  productId: number;

  @IsString()
  productName: string;

  @IsInt()
  quantity: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsNotEmpty()
  price: number;
}

export class CreateRoundDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderLineItemDto)
  lines: OrderLineItemDto[];
}
