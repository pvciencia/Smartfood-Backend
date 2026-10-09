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
      'Content-Disposition':
        'inline; filename="carta-restaurante-anticucheria-matias.pdf"',
      'Content-Length': buffer.length.toString(),
      'Cache-Control':
        'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0, s-maxage=0',
      Pragma: 'no-cache',
      Expires: '0',
      'Surrogate-Control': 'no-store',
      'CDN-Cache-Control': 'no-store',
      'Vercel-CDN-Cache-Control': 'no-store',
    });
    res.end(buffer);
  }
}
