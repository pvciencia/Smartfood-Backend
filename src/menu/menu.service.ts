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

  private normalizeCatName(name: string): string {
    return (name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  isEntradaCategory(name: string): boolean {
    const n = this.normalizeCatName(name);
    return n.includes('entrada');
  }

  isPlatoDelDiaCategory(name: string): boolean {
    const n = this.normalizeCatName(name);
    return (
      (n.includes('plato') && (n.includes('dia') || n.includes('fondo'))) ||
      n === 'menu' ||
      n === 'platos del dia' ||
      n === 'plato del dia'
    );
  }

  isDesayunoCategory(name: string): boolean {
    const n = this.normalizeCatName(name);
    return n.includes('desayuno');
  }

  isComboProduct(p: { isCombo?: boolean; category?: string }): boolean {
    if (p.isCombo) return true;
    const n = this.normalizeCatName(p.category || '');
    return n.includes('combo');
  }

  isStarControlledCategory(name: string): boolean {
    return (
      this.isEntradaCategory(name) ||
      this.isPlatoDelDiaCategory(name) ||
      this.isDesayunoCategory(name)
    );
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
      isDailyExtra: p.isDailyExtra,
      dailyShift: p.isDailySpecial || p.isDailyExtra ? activeShift : undefined,
      dishType: p.dishType,
      isSoldOut: p.isSoldOut,
      isHidden: p.isHidden,
      isCombo: p.isCombo,
    }));

    const entries = formatted.filter(
      (p) =>
        !this.isComboProduct(p) &&
        p.isDailySpecial &&
        (this.isEntradaCategory(p.category) || p.dishType === 'ENTRADA'),
    );

    const mainDishes = formatted.filter(
      (p) =>
        !this.isComboProduct(p) &&
        p.isDailySpecial &&
        !p.isDailyExtra &&
        (this.isPlatoDelDiaCategory(p.category) ||
          p.dishType === 'FONDO' ||
          (!p.dishType &&
            !this.isEntradaCategory(p.category) &&
            !this.isDesayunoCategory(p.category))),
    );

    const dailyExtras = formatted.filter(
      (p) =>
        !this.isComboProduct(p) &&
        p.isDailyExtra &&
        (this.isPlatoDelDiaCategory(p.category) ||
          p.dishType === 'FONDO' ||
          (!p.dishType &&
            !this.isEntradaCategory(p.category) &&
            !this.isDesayunoCategory(p.category))),
    );

    const dailySpecials = [...entries, ...mainDishes, ...dailyExtras];
    const permanentProducts = formatted.filter(
      (p) =>
        !this.isEntradaCategory(p.category) &&
        !this.isPlatoDelDiaCategory(p.category) &&
        (!this.isDesayunoCategory(p.category) || p.isDailySpecial),
    );

    return {
      dailyMenuPrice,
      dailySpecials,
      entries,
      mainDishes,
      dailyExtras,
      permanentProducts,
      shifts: {
        almuerzo: activeShift === 'lunch' ? dailySpecials : [],
        cena: activeShift === 'dinner' ? dailySpecials : [],
      },
    };
  }

  getCategoryRank(catName: string): number {
    const norm = this.normalizeCatName(catName);

    // 1 Combos
    if (norm.includes('combo')) return 1;

    // 2 Chicharrones
    if (norm.includes('chicharron')) return 2;

    // 3 Menu / Platos del día / Entradas y Fondos
    if (
      norm.includes('menu') ||
      (norm.includes('plato') &&
        (norm.includes('dia') || norm.includes('fondo'))) ||
      norm.includes('entrada')
    ) {
      return 3;
    }

    // 4 Jugos
    if (norm.includes('jugo')) return 4;

    // 5 Bebidas / Gaseosas / Refrescos
    if (
      norm.includes('bebida') ||
      norm.includes('gaseosa') ||
      norm.includes('refresco')
    )
      return 5;

    // 6 Desayuno
    if (norm.includes('desayuno')) return 6;

    // 7 Sandwich / Sándwich / Panes
    if (
      norm.includes('sandwich') ||
      norm.includes('sanguch') ||
      norm.includes('pan')
    )
      return 7;

    // 8 Complementos / Adicionales / Guarniciones
    if (
      norm.includes('complemento') ||
      norm.includes('adicional') ||
      norm.includes('guarnicion') ||
      norm.includes('acompañamiento') ||
      norm.includes('acompanamiento')
    ) {
      return 8;
    }

    return 99;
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

    // Filter by star rule: for Desayunos, Entradas, Platos del día, must have isDailySpecial === true or isDailyExtra === true
    const allowedProducts = products.filter((p) => {
      const catName = p.category?.name || '';
      if (this.isStarControlledCategory(catName)) {
        return p.isDailySpecial === true || p.isDailyExtra === true;
      }
      return true;
    });

    const formatted = allowedProducts.map((p) => {
      const comboItems =
        p.comboItems?.map((ci) => ({
          id: ci.id,
          productName: ci.product.name,
          quantity: ci.quantity,
        })) ?? [];

      const comboDescription = comboItems
        .map(
          (ci) =>
            `${ci.quantity > 1 ? `${ci.quantity}x ` : ''}${ci.productName}`,
        )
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
        isDailyExtra: p.isDailyExtra,
        dailyShift:
          p.isDailySpecial || p.isDailyExtra ? activeShift : undefined,
        dishType: p.dishType,
        isSoldOut: p.isSoldOut,
        isCombo: p.isCombo,
        comboItems,
        comboDescription,
      };
    });

    // Entradas and Platos del día with star go into Menu block
    const entries = formatted.filter(
      (p) =>
        !this.isComboProduct(p) &&
        p.isDailySpecial &&
        (this.isEntradaCategory(p.category) || p.dishType === 'ENTRADA'),
    );

    const mainDishes = formatted.filter(
      (p) =>
        !this.isComboProduct(p) &&
        p.isDailySpecial &&
        !p.isDailyExtra &&
        (this.isPlatoDelDiaCategory(p.category) ||
          p.dishType === 'FONDO' ||
          (!p.dishType &&
            !this.isEntradaCategory(p.category) &&
            !this.isDesayunoCategory(p.category))),
    );

    const dailyExtras = formatted.filter(
      (p) =>
        !this.isComboProduct(p) &&
        p.isDailyExtra &&
        (this.isPlatoDelDiaCategory(p.category) ||
          p.dishType === 'FONDO' ||
          (!p.dishType &&
            !this.isEntradaCategory(p.category) &&
            !this.isDesayunoCategory(p.category))),
    );

    const dailySpecials = [...entries, ...mainDishes, ...dailyExtras];
    const combos = formatted.filter((p) => this.isComboProduct(p));

    // Products that belong to regular categories (including Desayunos with star, excluding Entradas & Platos del Día which are in Menú)
    const permanentProducts = formatted.filter(
      (p) =>
        !this.isEntradaCategory(p.category) &&
        !this.isPlatoDelDiaCategory(p.category) &&
        !this.isComboProduct(p) &&
        !p.isBodega,
    );

    const categoryMap = new Map<string, typeof permanentProducts>();
    permanentProducts.forEach((prod) => {
      const cat = prod.category || 'General';
      if (!categoryMap.has(cat)) {
        categoryMap.set(cat, []);
      }
      categoryMap.get(cat)!.push(prod);
    });

    const categorizedMenu = Array.from(categoryMap.entries())
      .map(([category, items]) => ({
        category,
        items,
        rank: this.getCategoryRank(category),
      }))
      .sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        return a.category.localeCompare(b.category, 'es', {
          sensitivity: 'base',
        });
      })
      .map(({ category, items }) => ({ category, items }));

    return {
      dailyMenuPrice,
      dailySpecials,
      entries,
      mainDishes,
      dailyExtras,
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
