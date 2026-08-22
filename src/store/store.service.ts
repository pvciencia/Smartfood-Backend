import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSupplyCategoryDto } from './dto/create-supply-category.dto';
import { CreateSupplyDto } from './dto/create-supply.dto';
import { UpdateStockDto } from './dto/update-stock.dto';
import { RestockSupplyDto } from './dto/restock.dto';
import { MovementType } from '@prisma/client';

@Injectable()
export class StoreService {
  constructor(private readonly prisma: PrismaService) {}

  // Supply Categories
  async getCategories() {
    return this.prisma.supplyCategory.findMany({
      include: {
        _count: { select: { supplies: true } },
      },
      orderBy: { id: 'asc' },
    });
  }

  async createCategory(dto: CreateSupplyCategoryDto) {
    const existing = await this.prisma.supplyCategory.findUnique({
      where: { name: dto.name },
    });
    if (existing) {
      throw new BadRequestException(`La categoría '${dto.name}' ya existe`);
    }
    return this.prisma.supplyCategory.create({
      data: { name: dto.name },
    });
  }

  async updateCategory(id: number, name: string) {
    const category = await this.prisma.supplyCategory.findUnique({
      where: { id },
    });
    if (!category) {
      throw new NotFoundException('Categoría no encontrada');
    }
    const trimmed = name.trim();
    if (trimmed !== category.name) {
      const existing = await this.prisma.supplyCategory.findUnique({
        where: { name: trimmed },
      });
      if (existing && existing.id !== id) {
        throw new BadRequestException(`La categoría '${trimmed}' ya existe`);
      }
    }
    return this.prisma.supplyCategory.update({
      where: { id },
      data: { name: trimmed },
    });
  }

  async deleteCategory(
    id: number,
    force = false,
    reassignToCategoryId?: number,
  ) {
    const category = await this.prisma.supplyCategory.findUnique({
      where: { id },
      include: { _count: { select: { supplies: true } } },
    });
    if (!category) {
      throw new NotFoundException('Categoría no encontrada');
    }

    // 1. Reasignación
    if (reassignToCategoryId) {
      if (reassignToCategoryId === id) {
        throw new BadRequestException(
          'La categoría de destino debe ser diferente',
        );
      }
      const targetCategory = await this.prisma.supplyCategory.findUnique({
        where: { id: reassignToCategoryId },
      });
      if (!targetCategory) {
        throw new NotFoundException('La categoría de destino no existe');
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.supply.updateMany({
          where: { categoryId: id },
          data: { categoryId: reassignToCategoryId },
        });
        await tx.supplyCategory.delete({ where: { id } });
      });

      return {
        success: true,
        message: `Categoría eliminada y sus insumos reasignados a '${targetCategory.name}'`,
      };
    }

    // 2. Sin reasignación
    const suppliesCount = category._count.supplies;
    if (suppliesCount > 0 && !force) {
      throw new BadRequestException(
        `No se puede eliminar la categoría porque contiene ${suppliesCount} insumos asociados. Reasigna los insumos o confirma la eliminación forzada.`,
      );
    }

    if (suppliesCount === 0) {
      await this.prisma.supplyCategory.delete({ where: { id } });
      return { success: true, message: 'Categoría eliminada exitosamente' };
    }

    // 3. Forzar borrado eliminando insumos y movimientos en cascada
    await this.prisma.$transaction(async (tx) => {
      const supplies = await tx.supply.findMany({
        where: { categoryId: id },
        select: { id: true },
      });
      const supplyIds = supplies.map((s) => s.id);

      if (supplyIds.length > 0) {
        await tx.supplyMovement.deleteMany({
          where: { supplyId: { in: supplyIds } },
        });
        await tx.supply.deleteMany({
          where: { categoryId: id },
        });
      }

      await tx.supplyCategory.delete({ where: { id } });
    });

    return {
      success: true,
      message: 'Categoría e insumos eliminados exitosamente',
    };
  }

  // Supplies
  async getSupplies(categoryId?: number) {
    const where = categoryId ? { categoryId } : {};
    const supplies = await this.prisma.supply.findMany({
      where,
      include: { category: true },
      orderBy: { id: 'asc' },
    });

    return supplies.map((s) => ({
      id: s.id,
      name: s.name,
      unit: s.unit,
      categoryId: s.categoryId,
      category: s.category.name,
      stock: Number(s.stock),
      minStock: Number(s.minStock),
    }));
  }

  async createSupply(dto: CreateSupplyDto, userId: number) {
    const category = await this.prisma.supplyCategory.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new NotFoundException('La categoría especificada no existe');
    }

    const supply = await this.prisma.supply.create({
      data: {
        name: dto.name,
        unit: dto.unit,
        categoryId: dto.categoryId,
        stock: dto.stock,
        minStock: dto.minStock ?? 3,
      },
      include: { category: true },
    });

    if (dto.stock > 0) {
      await this.prisma.supplyMovement.create({
        data: {
          supplyId: supply.id,
          type: MovementType.IN,
          quantity: dto.stock,
          notes: 'Registro inicial de stock',
          createdById: userId,
        },
      });
    }

    return {
      id: supply.id,
      name: supply.name,
      unit: supply.unit,
      categoryId: supply.categoryId,
      category: supply.category.name,
      stock: Number(supply.stock),
      minStock: Number(supply.minStock),
    };
  }

  async updateStock(id: number, dto: UpdateStockDto, userId: number) {
    const supply = await this.prisma.supply.findUnique({ where: { id } });
    if (!supply) {
      throw new NotFoundException('Insumo no encontrado');
    }

    const currentStock = Number(supply.stock);
    const newStock = Math.max(0, currentStock + dto.delta);

    const updated = await this.prisma.supply.update({
      where: { id },
      data: { stock: newStock },
      include: { category: true },
    });

    await this.prisma.supplyMovement.create({
      data: {
        supplyId: id,
        type: dto.delta >= 0 ? MovementType.IN : MovementType.OUT,
        quantity: Math.abs(dto.delta),
        notes: `Ajuste manual de stock (${dto.delta >= 0 ? '+' : ''}${dto.delta})`,
        createdById: userId,
      },
    });

    return {
      id: updated.id,
      name: updated.name,
      unit: updated.unit,
      categoryId: updated.categoryId,
      category: updated.category.name,
      stock: Number(updated.stock),
      minStock: Number(updated.minStock),
    };
  }

  async restockSupply(id: number, dto: RestockSupplyDto, userId: number) {
    const supply = await this.prisma.supply.findUnique({ where: { id } });
    if (!supply) {
      throw new NotFoundException('Insumo no encontrado');
    }

    const updated = await this.prisma.supply.update({
      where: { id },
      data: {
        stock: { increment: dto.amount },
      },
      include: { category: true },
    });

    await this.prisma.supplyMovement.create({
      data: {
        supplyId: id,
        type: MovementType.IN,
        quantity: dto.amount,
        notes: 'Reabastecimiento de insumo',
        createdById: userId,
      },
    });

    return {
      id: updated.id,
      name: updated.name,
      unit: updated.unit,
      categoryId: updated.categoryId,
      category: updated.category.name,
      stock: Number(updated.stock),
      minStock: Number(updated.minStock),
    };
  }

  async deleteSupply(id: number) {
    const supply = await this.prisma.supply.findUnique({ where: { id } });
    if (!supply) {
      throw new NotFoundException('Insumo no encontrado');
    }
    return this.prisma.supply.delete({ where: { id } });
  }
}
