import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ReportsService } from './reports.service';

@Controller('reports')
@UseGuards(JwtAuthGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('customers')
  getCustomersReport(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getCustomersReport(from, to);
  }

  @Get('customers/pdf')
  async downloadCustomersPdf(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const buffer = await this.reportsService.generateCustomersPdf(from, to);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="reporte_clientes.pdf"',
      'Content-Length': buffer.length.toString(),
    });
    res.end(buffer);
  }

  @Get('sales')
  getSalesReport(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getSalesReport(from, to);
  }

  @Get('sales/pdf')
  async downloadSalesPdf(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const buffer = await this.reportsService.generateSalesPdf(from, to);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="reporte_ventas.pdf"',
      'Content-Length': buffer.length.toString(),
    });
    res.end(buffer);
  }
}
