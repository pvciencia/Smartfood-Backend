import { Injectable } from '@nestjs/common';
import { BoxRepository } from './box.repository';

@Injectable()
export class BoxService {
  constructor(private readonly boxRepository: BoxRepository) {}
}
