import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductCategoryDto } from './dto/create-product-category.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ToggleSpecialDto } from './dto/toggle-special.dto';
import { CreateComboDto } from './dto/create-combo.dto';
import { DailyShift } from '@prisma/client';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  private getPeruTodayStart(): Date {
    const now = new Date();
    const peruTime = new Date(now.getTime() - 5 * 60 * 60 * 1000);
    const year = peruTime.getUTCFullYear();
    const month = peruTime.getUTCMonth();
    const day = peruTime.getUTCDate();
    return new Date(Date.UTC(year, month, day, 5, 0, 0));
  }

  private getPeruCurrentShift(): DailyShift {
    const peruHour = (new Date().getUTCHours() - 5 + 24) % 24;
    return peruHour < 17 ? DailyShift.LUNCH : DailyShift.DINNER;
  }

  @Cron('0 0 * * *', { timeZone: 'America/Lima' })
  async handleMidnightCleanup() {
    // Los productos permanecen registrados en el catálogo de productos.
  }

  // Categories
  async getCategories() {
    return this.prisma.productCategory.findMany({
      include: {
        _count: { select: { products: true } },
      },
      orderBy: { id: 'asc' },
    });
  }

  async createCategory(dto: CreateProductCategoryDto) {
    const existing = await this.prisma.productCategory.findUnique({
      where: { name: dto.name },
    });
    if (existing) {
      throw new BadRequestException(`La categoría '${dto.name}' ya existe`);
    }

    return this.prisma.productCategory.create({
      data: {
        name: dto.name,
        isDishCategory: dto.isDishCategory ?? false,
        isBodega: dto.isBodega ?? false,
      },
    });
  }

  async updateCategory(id: number, dto: { isDishCategory?: boolean; isBodega?: boolean; name?: string }) {
    const category = await this.prisma.productCategory.findUnique({ where: { id } });
    if (!category) {
      throw new NotFoundException('Categoría no encontrada');
    }
    return this.prisma.productCategory.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.isDishCategory !== undefined && { isDishCategory: dto.isDishCategory }),
        ...(dto.isBodega !== undefined && { isBodega: dto.isBodega }),
      },
    });
  }

  async deleteCategory(id: number, force = false) {
    const category = await this.prisma.productCategory.findUnique({
      where: { id },
      include: {
        products: {
          include: {
            orderLines: { select: { id: true }, take: 1 },
            comboItems: true,
            parentCombos: true,
          },
        },
      },
    });
    if (!category) {
      throw new NotFoundException('Categoría no encontrada');
    }

    const activeProducts = category.products.filter((p) => p.isAvailable);

    if (activeProducts.length > 0 && !force) {
      throw new BadRequestException(
        `No se puede eliminar la categoría porque contiene ${activeProducts.length} productos asociados`,
      );
    }

    if (category.products.length === 0) {
      return this.prisma.productCategory.delete({ where: { id } });
    }

    await this.prisma.$transaction(async (tx) => {
      for (const prod of category.products) {
        // Eliminar relaciones de combo si existen
        await tx.comboItem.deleteMany({
          where: { OR: [{ comboId: prod.id }, { productId: prod.id }] },
        });

        // Si el producto tiene historial en comandas/órdenes
        if (prod.orderLines && prod.orderLines.length > 0) {
          let fallbackCat = await tx.productCategory.findFirst({
            where: { name: 'General', id: { not: id } },
          });
          if (!fallbackCat) {
            fallbackCat = await tx.productCategory.findFirst({
              where: { id: { not: id } },
            });
          }
          if (!fallbackCat) {
            fallbackCat = await tx.productCategory.create({
              data: {
                name: 'General',
                isDishCategory: false,
                isBodega: false,
              },
            });
          }

          await tx.product.update({
            where: { id: prod.id },
            data: {
              categoryId: fallbackCat.id,
              isAvailable: false,
            },
          });
        } else {
          await tx.product.delete({
            where: { id: prod.id },
          });
        }
      }

      await tx.productCategory.delete({
        where: { id },
      });
    });

    return { success: true };
  }

  // Products
  async getProducts(categoryId?: number, search?: string) {
    const where: any = { isAvailable: true };
    if (categoryId) where.categoryId = categoryId;
    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }

    const products = await this.prisma.product.findMany({
      where,
      include: {
        category: true,
        comboItems: {
          include: {
            product: true,
          },
        },
      },
      orderBy: { id: 'asc' },
    });

    const activeShift = this.getPeruCurrentShift().toLowerCase();

    return products.map((p) => {
      const items = p.comboItems?.map((ci) => ({
        id: ci.id,
        productId: ci.productId,
        productName: ci.product.name,
        unitPrice: Number(ci.product.price),
        quantity: ci.quantity,
        subtotal: Number(ci.product.price) * ci.quantity,
      })) ?? [];

      const regularPrice = items.reduce((acc, curr) => acc + curr.subtotal, 0);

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
        stock: p.stock ?? 0,
        isSoldOut: p.isSoldOut,
        isHidden: p.isHidden,
        isCombo: p.isCombo,
        items: p.isCombo ? items : undefined,
        regularPrice: p.isCombo ? regularPrice : undefined,
      };
    });
  }

  async createProduct(dto: CreateProductDto) {
    const category = await this.prisma.productCategory.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new NotFoundException('La categoría especificada no existe');
    }

    const isDaily = dto.isDailySpecial ?? false;
    const autoShift = isDaily ? this.getPeruCurrentShift() : null;

    const product = await this.prisma.product.create({
      data: {
        name: dto.name,
        price: dto.price,
        categoryId: dto.categoryId,
        isDailySpecial: isDaily,
        dailyShift: autoShift,
        dishType: dto.dishType,
        stock: dto.stock ?? 0,
        isSoldOut: dto.isSoldOut ?? false,
        isHidden: dto.isHidden ?? false,
      },
      include: { category: true },
    });

    return {
      id: product.id,
      name: product.name,
      price: Number(product.price),
      categoryId: product.categoryId,
      category: product.category.name,
      isDishCategory: product.category.isDishCategory,
      isBodega: product.category.isBodega,
      isDailySpecial: product.isDailySpecial,
      dailyShift: product.isDailySpecial ? this.getPeruCurrentShift().toLowerCase() : undefined,
      dishType: product.dishType,
      stock: product.stock ?? 0,
      isSoldOut: product.isSoldOut,
      isHidden: product.isHidden,
    };
  }

  async updateProduct(id: number, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { comboItems: true },
    });
    if (!existing) {
      throw new NotFoundException('Producto no encontrado');
    }

    if (dto.items && (existing.isCombo || dto.items.length > 0)) {
      if (dto.items.length === 0) {
        throw new BadRequestException('El combo debe contener al menos un producto');
      }

      const productIds = dto.items.map((i) => i.productId);
      const targetProducts = await this.prisma.product.findMany({
        where: { id: { in: productIds } },
      });

      if (targetProducts.length !== productIds.length) {
        throw new BadRequestException(
          'Uno o más productos seleccionados para el combo no existen o no están disponibles',
        );
      }
    }

    const isDaily = dto.isDailySpecial !== undefined ? dto.isDailySpecial : existing.isDailySpecial;
    const autoShift = isDaily ? this.getPeruCurrentShift() : null;

    const product = await this.prisma.$transaction(async (tx) => {
      if (dto.items && (existing.isCombo || dto.items.length > 0)) {
        await tx.comboItem.deleteMany({ where: { comboId: id } });
        await tx.comboItem.createMany({
          data: dto.items.map((i) => ({
            comboId: id,
            productId: i.productId,
            quantity: i.quantity,
          })),
        });
      }

      return tx.product.update({
        where: { id },
        data: {
          ...(dto.name && { name: dto.name }),
          ...(dto.price !== undefined && { price: dto.price }),
          ...(dto.categoryId && { categoryId: dto.categoryId }),
          ...(dto.isDailySpecial !== undefined && { isDailySpecial: dto.isDailySpecial }),
          dailyShift: autoShift,
          ...(dto.dishType !== undefined && { dishType: dto.dishType }),
          ...(dto.stock !== undefined && { stock: dto.stock }),
          ...(dto.isSoldOut !== undefined && { isSoldOut: dto.isSoldOut }),
          ...(dto.isHidden !== undefined && { isHidden: dto.isHidden }),
        },
        include: {
          category: true,
          comboItems: {
            include: {
              product: true,
            },
          },
        },
      });
    });

    const items = product.comboItems?.map((ci) => ({
      id: ci.id,
      productId: ci.productId,
      productName: ci.product.name,
      unitPrice: Number(ci.product.price),
      quantity: ci.quantity,
      subtotal: Number(ci.product.price) * ci.quantity,
    })) ?? [];

    const regularPrice = items.reduce((acc, curr) => acc + curr.subtotal, 0);

    return {
      id: product.id,
      name: product.name,
      price: Number(product.price),
      categoryId: product.categoryId,
      category: product.category.name,
      isDishCategory: product.category.isDishCategory,
      isBodega: product.category.isBodega,
      isDailySpecial: product.isDailySpecial,
      dailyShift: product.dailyShift ? product.dailyShift.toLowerCase() : undefined,
      dishType: product.dishType,
      stock: product.stock ?? 0,
      isSoldOut: product.isSoldOut,
      isHidden: product.isHidden,
      isCombo: product.isCombo,
      items: product.isCombo ? items : undefined,
      regularPrice: product.isCombo ? regularPrice : undefined,
    };
  }

  async patchStock(id: number, stock: number) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { stock },
      include: { category: true },
    });

    return {
      id: updated.id,
      name: updated.name,
      price: Number(updated.price),
      categoryId: updated.categoryId,
      category: updated.category.name,
      isDishCategory: updated.category.isDishCategory,
      isBodega: updated.category.isBodega,
      isDailySpecial: updated.isDailySpecial,
      dailyShift: updated.dailyShift ? updated.dailyShift.toLowerCase() : undefined,
      stock: updated.stock ?? 0,
      isSoldOut: updated.isSoldOut,
      isHidden: updated.isHidden,
    };
  }

  async toggleSoldOut(id: number, isSoldOut: boolean) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { isSoldOut },
      include: { category: true },
    });

    return {
      id: updated.id,
      name: updated.name,
      price: Number(updated.price),
      categoryId: updated.categoryId,
      category: updated.category.name,
      isDishCategory: updated.category.isDishCategory,
      isBodega: updated.category.isBodega,
      isDailySpecial: updated.isDailySpecial,
      dailyShift: updated.dailyShift ? updated.dailyShift.toLowerCase() : undefined,
      stock: updated.stock ?? 0,
      isSoldOut: updated.isSoldOut,
      isHidden: updated.isHidden,
    };
  }

  async toggleHidden(id: number, isHidden: boolean) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { isHidden },
      include: { category: true },
    });

    return {
      id: updated.id,
      name: updated.name,
      price: Number(updated.price),
      categoryId: updated.categoryId,
      category: updated.category.name,
      isDishCategory: updated.category.isDishCategory,
      isBodega: updated.category.isBodega,
      isDailySpecial: updated.isDailySpecial,
      dailyShift: updated.dailyShift ? updated.dailyShift.toLowerCase() : undefined,
      stock: updated.stock ?? 0,
      isSoldOut: updated.isSoldOut,
      isHidden: updated.isHidden,
    };
  }

  async deleteProduct(id: number) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }

    // Eliminar el producto de cualquier combo donde participe (o si es el propio combo)
    await this.prisma.comboItem.deleteMany({
      where: {
        OR: [{ productId: id }, { comboId: id }],
      },
    });

    try {
      return await this.prisma.product.delete({ where: { id } });
    } catch (error) {
      // Si el producto tiene comandas u órdenes históricas asociadas, se deshabilita para evitar fallas relacionales
      return await this.prisma.product.update({
        where: { id },
        data: { isAvailable: false },
      });
    }
  }

  async toggleDailySpecial(id: number, dto: ToggleSpecialDto) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }

    const autoShift = dto.isDailySpecial ? this.getPeruCurrentShift() : null;

    return this.prisma.product.update({
      where: { id },
      data: {
        isDailySpecial: dto.isDailySpecial,
        dailyShift: autoShift,
      },
      include: { category: true },
    });
  }

  async getNextComboName() {
    const count = await this.prisma.product.count({
      where: { isCombo: true },
    });
    return { name: `Combo ${count + 1}` };
  }

  async createCombo(dto: CreateComboDto) {
    const comboName = dto.name?.trim() ? dto.name.trim() : (await this.getNextComboName()).name;

    let categoryId = dto.categoryId;
    if (!categoryId) {
      let comboCategory = await this.prisma.productCategory.findFirst({
        where: { name: { equals: 'Combos', mode: 'insensitive' } },
      });
      if (!comboCategory) {
        comboCategory = await this.prisma.productCategory.create({
          data: {
            name: 'Combos',
            isDishCategory: true,
            isBodega: false,
          },
        });
      }
      categoryId = comboCategory.id;
    } else {
      const cat = await this.prisma.productCategory.findUnique({
        where: { id: categoryId },
      });
      if (!cat) {
        throw new NotFoundException('La categoría especificada no existe');
      }
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('El combo debe contener al menos un producto');
    }

    const productIds = dto.items.map((i) => i.productId);
    const existingProducts = await this.prisma.product.findMany({
      where: { id: { in: productIds }, isAvailable: true },
    });

    if (existingProducts.length !== productIds.length) {
      throw new BadRequestException(
        'Uno o más productos seleccionados para el combo no existen o no están disponibles',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          name: comboName,
          price: dto.price,
          categoryId: categoryId!,
          isCombo: true,
          isDailySpecial: dto.isDailySpecial ?? false,
          dailyShift: dto.dailyShift,
          stock: dto.stock ?? 0,
          isSoldOut: dto.isSoldOut ?? false,
          isHidden: dto.isHidden ?? false,
          comboItems: {
            create: dto.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
            })),
          },
        },
        include: {
          category: true,
          comboItems: {
            include: {
              product: true,
            },
          },
        },
      });

      return product;
    });

    const items = created.comboItems.map((ci) => ({
      id: ci.id,
      productId: ci.productId,
      productName: ci.product.name,
      unitPrice: Number(ci.product.price),
      quantity: ci.quantity,
      subtotal: Number(ci.product.price) * ci.quantity,
    }));

    const regularPrice = items.reduce((acc, curr) => acc + curr.subtotal, 0);

    return {
      id: created.id,
      name: created.name,
      price: Number(created.price),
      categoryId: created.categoryId,
      category: created.category.name,
      isDishCategory: created.category.isDishCategory,
      isBodega: created.category.isBodega,
      isDailySpecial: created.isDailySpecial,
      dailyShift: created.dailyShift ? created.dailyShift.toLowerCase() : undefined,
      stock: created.stock ?? 0,
      isSoldOut: created.isSoldOut,
      isHidden: created.isHidden,
      isCombo: true,
      items,
      regularPrice,
    };
  }
}
