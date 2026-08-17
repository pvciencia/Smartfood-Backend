import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductCategoryDto } from './dto/create-product-category.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ToggleSpecialDto } from './dto/toggle-special.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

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

  async deleteCategory(id: number) {
    const category = await this.prisma.productCategory.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!category) {
      throw new NotFoundException('Categoría no encontrada');
    }
    if (category._count.products > 0) {
      throw new BadRequestException(
        `No se puede eliminar la categoría porque contiene ${category._count.products} productos asociados`,
      );
    }
    return this.prisma.productCategory.delete({ where: { id } });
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
      include: { category: true },
      orderBy: { id: 'asc' },
    });

    return products.map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      categoryId: p.categoryId,
      category: p.category.name,
      isDishCategory: p.category.isDishCategory,
      isBodega: p.category.isBodega,
      isDailySpecial: p.isDailySpecial,
      dailyShift: p.dailyShift ? p.dailyShift.toLowerCase() : undefined,
      stock: p.stock ?? 0,
      isSoldOut: p.isSoldOut,
      isHidden: p.isHidden,
    }));
  }

  async createProduct(dto: CreateProductDto) {
    const category = await this.prisma.productCategory.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new NotFoundException('La categoría especificada no existe');
    }

    const product = await this.prisma.product.create({
      data: {
        name: dto.name,
        price: dto.price,
        categoryId: dto.categoryId,
        isDailySpecial: dto.isDailySpecial ?? false,
        dailyShift: dto.dailyShift,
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
      dailyShift: product.dailyShift ? product.dailyShift.toLowerCase() : undefined,
      stock: product.stock ?? 0,
      isSoldOut: product.isSoldOut,
      isHidden: product.isHidden,
    };
  }

  async updateProduct(id: number, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Producto no encontrado');
    }

    const product = await this.prisma.product.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.price !== undefined && { price: dto.price }),
        ...(dto.categoryId && { categoryId: dto.categoryId }),
        ...(dto.isDailySpecial !== undefined && { isDailySpecial: dto.isDailySpecial }),
        ...(dto.dailyShift !== undefined && { dailyShift: dto.dailyShift }),
        ...(dto.stock !== undefined && { stock: dto.stock }),
        ...(dto.isSoldOut !== undefined && { isSoldOut: dto.isSoldOut }),
        ...(dto.isHidden !== undefined && { isHidden: dto.isHidden }),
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
      dailyShift: product.dailyShift ? product.dailyShift.toLowerCase() : undefined,
      stock: product.stock ?? 0,
      isSoldOut: product.isSoldOut,
      isHidden: product.isHidden,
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

    return this.prisma.product.update({
      where: { id },
      data: {
        isDailySpecial: dto.isDailySpecial,
        dailyShift: dto.isDailySpecial ? (dto.dailyShift || 'BOTH') : null,
      },
      include: { category: true },
    });
  }
}
