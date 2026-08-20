import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MenuPdfService } from './menu-pdf.service';

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly menuPdfService: MenuPdfService,
  ) {}

  async getMenuSettings() {
    const setting = await this.prisma.storeSetting.findUnique({
      where: { key: 'DAILY_MENU_PRICE' },
    });
    const dailyMenuPrice = setting ? parseFloat(setting.value) || 15.0 : 15.0;
    return {
      dailyMenuPrice,
    };
  }

  async updateMenuSettings(dto: { dailyMenuPrice?: number }) {
    if (dto.dailyMenuPrice !== undefined) {
      await this.prisma.storeSetting.upsert({
        where: { key: 'DAILY_MENU_PRICE' },
        update: { value: dto.dailyMenuPrice.toFixed(2) },
        create: {
          key: 'DAILY_MENU_PRICE',
          value: dto.dailyMenuPrice.toFixed(2),
        },
      });
    }
    return this.getMenuSettings();
  }

  private getPeruTodayStart(): Date {
    const now = new Date();
    const peruTime = new Date(now.getTime() - 5 * 60 * 60 * 1000);
    const year = peruTime.getUTCFullYear();
    const month = peruTime.getUTCMonth();
    const day = peruTime.getUTCDate();
    return new Date(Date.UTC(year, month, day, 5, 0, 0));
  }

  private getPeruCurrentShift(): 'lunch' | 'dinner' {
    const peruHour = (new Date().getUTCHours() - 5 + 24) % 24;
    return peruHour < 17 ? 'lunch' : 'dinner';
  }

  async getDailyMenu() {
    const { dailyMenuPrice } = await this.getMenuSettings();
    const activeShift = this.getPeruCurrentShift();

    const products = await this.prisma.product.findMany({
      where: { isAvailable: true },
      include: { category: true },
      orderBy: { id: 'asc' },
    });

    const formatted = products.map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      categoryId: p.categoryId,
      category: p.category.name,
      isDishCategory: p.category.isDishCategory,
      isBodega: p.category.isBodega,
      isDailySpecial: p.isDailySpecial,
      dailyShift: p.isDailySpecial ? activeShift : undefined,
      dishType: p.dishType,
      isSoldOut: p.isSoldOut,
      isHidden: p.isHidden,
    }));

    const dailySpecials = formatted.filter((p) => p.isDailySpecial);
    const permanentProducts = formatted.filter((p) => !p.isDailySpecial);

    const entries = dailySpecials.filter((p) => p.dishType === 'ENTRADA');
    const mainDishes = dailySpecials.filter((p) => p.dishType === 'FONDO' || (!p.dishType && p.isDailySpecial));

    return {
      dailyMenuPrice,
      dailySpecials,
      entries,
      mainDishes,
      permanentProducts,
      shifts: {
        almuerzo: activeShift === 'lunch' ? dailySpecials : [],
        cena: activeShift === 'dinner' ? dailySpecials : [],
      },
    };
  }

  async getPublicMenu() {
    const { dailyMenuPrice } = await this.getMenuSettings();
    const activeShift = this.getPeruCurrentShift();

    const products = await this.prisma.product.findMany({
      where: {
        isAvailable: true,
        isHidden: false,
      },
      include: {
        category: true,
        comboItems: {
          include: {
            product: true,
          },
        },
      },
      orderBy: [{ categoryId: 'asc' }, { id: 'asc' }],
    });

    const formatted = products.map((p) => {
      const comboItems = p.comboItems?.map((ci) => ({
        id: ci.id,
        productName: ci.product.name,
        quantity: ci.quantity,
      })) ?? [];

      const comboDescription = comboItems
        .map((ci) => `${ci.quantity > 1 ? `${ci.quantity}x ` : ''}${ci.productName}`)
        .join(' + ');

      return {
        id: p.id,
        name: p.name,
        price: Number(p.price),
        categoryId: p.categoryId,
        category: p.category.name,
        isDishCategory: p.category.isDishCategory,
        isBodega: p.category.isBodega,
        isDailySpecial: p.isDailySpecial,
        dailyShift: p.isDailySpecial ? activeShift : undefined,
        dishType: p.dishType,
        isSoldOut: p.isSoldOut,
        isCombo: p.isCombo,
        comboItems,
        comboDescription,
      };
    });

    const dailySpecials = formatted.filter((p) => p.isDailySpecial);
    const combos = formatted.filter((p) => p.isCombo);
    const permanentProducts = formatted.filter((p) => !p.isDailySpecial && !p.isCombo && !p.isBodega);

    const entries = dailySpecials.filter((p) => p.dishType === 'ENTRADA');
    const mainDishes = dailySpecials.filter((p) => p.dishType === 'FONDO' || (!p.dishType && p.isDailySpecial));

    const categoryMap = new Map<string, typeof permanentProducts>();
    permanentProducts.forEach((prod) => {
      const cat = prod.category || 'General';
      if (!categoryMap.has(cat)) {
        categoryMap.set(cat, []);
      }
      categoryMap.get(cat)!.push(prod);
    });

    const categorizedMenu = Array.from(categoryMap.entries()).map(([category, items]) => ({
      category,
      items,
    }));

    return {
      dailyMenuPrice,
      dailySpecials,
      entries,
      mainDishes,
      combos,
      permanentProducts,
      categorizedMenu,
      shifts: {
        almuerzo: activeShift === 'lunch' ? dailySpecials : [],
        cena: activeShift === 'dinner' ? dailySpecials : [],
      },
    };
  }

  async getPublicMenuPdf(): Promise<Buffer> {
    const publicMenu = await this.getPublicMenu();
    return this.menuPdfService.generateMenuPdf(publicMenu);
  }
}

