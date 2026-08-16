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
      data: { name: dto.name },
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
      isDailySpecial: p.isDailySpecial,
      dailyShift: p.dailyShift ? p.dailyShift.toLowerCase() : undefined,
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
      },
      include: { category: true },
    });

    return {
      id: product.id,
      name: product.name,
      price: Number(product.price),
      categoryId: product.categoryId,
      category: product.category.name,
      isDailySpecial: product.isDailySpecial,
      dailyShift: product.dailyShift ? product.dailyShift.toLowerCase() : undefined,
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
      },
      include: { category: true },
    });

    return {
      id: product.id,
      name: product.name,
      price: Number(product.price),
      categoryId: product.categoryId,
      category: product.category.name,
      isDailySpecial: product.isDailySpecial,
      dailyShift: product.dailyShift ? product.dailyShift.toLowerCase() : undefined,
    };
  }

  async deleteProduct(id: number) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }
    return this.prisma.product.delete({ where: { id } });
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
