import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  async getDailyMenu() {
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
      dailyShift: p.dailyShift ? p.dailyShift.toLowerCase() : undefined,
      isSoldOut: p.isSoldOut,
      isHidden: p.isHidden,
    }));

    const dailySpecials = formatted.filter((p) => p.isDailySpecial);
    const permanentProducts = formatted.filter((p) => !p.isDailySpecial);

    return {
      dailySpecials,
      permanentProducts,
      shifts: {
        almuerzo: dailySpecials.filter(
          (p) => p.dailyShift === 'lunch' || p.dailyShift === 'both',
        ),
        cena: dailySpecials.filter(
          (p) => p.dailyShift === 'dinner' || p.dailyShift === 'both',
        ),
      },
    };
  }

  async getPublicMenu() {
    const products = await this.prisma.product.findMany({
      where: {
        isAvailable: true,
        isHidden: false,
      },
      include: { category: true },
      orderBy: [{ categoryId: 'asc' }, { id: 'asc' }],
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
      dailyShift: p.dailyShift ? p.dailyShift.toLowerCase() : undefined,
      isSoldOut: p.isSoldOut,
    }));

    const dailySpecials = formatted.filter((p) => p.isDailySpecial);
    const permanentProducts = formatted.filter((p) => !p.isDailySpecial);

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
      dailySpecials,
      permanentProducts,
      categorizedMenu,
      shifts: {
        almuerzo: dailySpecials.filter(
          (p) => p.dailyShift === 'lunch' || p.dailyShift === 'both',
        ),
        cena: dailySpecials.filter(
          (p) => p.dailyShift === 'dinner' || p.dailyShift === 'both',
        ),
      },
    };
  }
}
