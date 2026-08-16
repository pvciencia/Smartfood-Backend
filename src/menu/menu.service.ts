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
      isDailySpecial: p.isDailySpecial,
      dailyShift: p.dailyShift ? p.dailyShift.toLowerCase() : undefined,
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
}
