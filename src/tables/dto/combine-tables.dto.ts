import { IsInt, IsNotEmpty } from 'class-validator';

export class CombineTablesDto {
  @IsNotEmpty()
  @IsInt()
  mainTableId: number;

  @IsNotEmpty()
  @IsInt()
  joinedTableId: number;
}
