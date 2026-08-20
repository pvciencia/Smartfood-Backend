import { Body, Controller, Get, Patch, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Public } from '../auth/public.decorator';
import { MenuService } from './menu.service';

@Controller('menu')
@UseGuards(JwtAuthGuard)
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get('settings')
  getSettings() {
    return this.menuService.getMenuSettings();
  }

  @Patch('settings')
  updateSettings(@Body() body: { dailyMenuPrice?: number }) {
    return this.menuService.updateMenuSettings(body);
  }

  @Get('daily')
  getDailyMenu() {
    return this.menuService.getDailyMenu();
  }

  @Public()
  @Get('public')
  getPublicMenu() {
    return this.menuService.getPublicMenu();
  }

  @Public()
  @Get('public/pdf')
  async getPublicMenuPdf(@Res() res: Response) {
    const buffer = await this.menuService.getPublicMenuPdf();
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="carta-lachicharroneria.pdf"',
      'Content-Length': buffer.length.toString(),
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(buffer);
  }
}

