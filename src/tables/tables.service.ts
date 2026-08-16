import { Injectable } from '@nestjs/common';
import { TablesRepository } from './tables.repository';

@Injectable()
export class TablesService {
  constructor(private readonly tablesRepository: TablesRepository) {}
}
