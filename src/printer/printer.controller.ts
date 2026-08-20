import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrinterService } from './printer.service';
import {
  PrintComandaDto,
  PrintTicketDto,
  UpdatePrinterConfigDto,
} from './dto/printer.dto';

@Controller('printer')
@UseGuards(JwtAuthGuard)
export class PrinterController {
  constructor(private readonly printerService: PrinterService) {}

  @Get('config')
  getConfig() {
    return this.printerService.getConfig();
  }

  @Put('config')
  updateConfig(@Body() dto: UpdatePrinterConfigDto) {
    return this.printerService.updateConfig(dto);
  }

  @Post('test')
  testPrint(@Body() body?: { ip?: string; port?: number }) {
    return this.printerService.testPrint(body?.ip, body?.port);
  }

  @Post('comanda')
  printComanda(@Body() dto: PrintComandaDto) {
    return this.printerService.printComanda(dto);
  }

  @Post('ticket')
  printTicket(@Body() dto: PrintTicketDto) {
    return this.printerService.printTicket(dto);
  }
}
