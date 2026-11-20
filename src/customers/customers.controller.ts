import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';

@Controller('customers')
@UseGuards(JwtAuthGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  search(@Query('search') search?: string) {
    return this.customersService.search(search);
  }

  @Get('dni/:dni')
  findByDni(@Param('dni') dni: string) {
    return this.customersService.findByDni(dni);
  }

  @Get(':id')
  findById(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.findById(id);
  }

  @Post()
  upsert(@Body() dto: CreateCustomerDto) {
    return this.customersService.upsert(dto);
  }
}
