import { IsOptional, IsString } from 'class-validator';

export class OpenTableDto {
  @IsOptional()
  @IsString()
  customerDni?: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  customerEmail?: string;
}
