import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Public } from '../auth/public.decorator';
import { MenuService } from './menu.service';

@Controller('menu')
@UseGuards(JwtAuthGuard)
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get('daily')
  getDailyMenu() {
    return this.menuService.getDailyMenu();
  }

  @Public()
  @Get('public')
  getPublicMenu() {
    return this.menuService.getPublicMenu();
  }
}
