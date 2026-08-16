import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateFloorDto } from './dto/create-floor.dto';
import { CreateTableDto } from './dto/create-table.dto';
import { CreateRoundDto } from './dto/create-round.dto';
import { CloseTableDto } from './dto/close-table.dto';
import { TableStatus, OrderStatus, PaymentMethod } from '@prisma/client';

@Injectable()
export class TablesService {
  constructor(private readonly prisma: PrismaService) {}

  // Floors
  async getFloors() {
    return this.prisma.floor.findMany({
      include: {
        _count: {
          select: { tables: true },
        },
      },
      orderBy: { id: 'asc' },
    });
  }

  async createFloor(dto: CreateFloorDto) {
    const existing = await this.prisma.floor.findUnique({
      where: { name: dto.name },
    });
    if (existing) {
      throw new BadRequestException(`El piso '${dto.name}' ya existe`);
    }
    return this.prisma.floor.create({
      data: { name: dto.name },
    });
  }

  async deleteFloor(id: number) {
    const floor = await this.prisma.floor.findUnique({ where: { id } });
    if (!floor) {
      throw new NotFoundException('Piso no encontrado');
    }
    return this.prisma.floor.delete({ where: { id } });
  }

  // Tables
  async getTables(floorId?: number) {
    const where = floorId ? { floorId } : {};
    const tables = await this.prisma.table.findMany({
      where,
      include: {
        floor: true,
        orders: {
          where: { status: OrderStatus.OPEN },
          include: {
            waiter: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
            rounds: {
              include: { lines: true },
              orderBy: { roundNum: 'asc' },
            },
            lines: true,
          },
          take: 1,
        },
      },
      orderBy: { id: 'asc' },
    });

    return tables.map((t) => {
      const activeOrder = t.orders[0];
      const waiterName = activeOrder?.waiter
        ? [activeOrder.waiter.firstName, activeOrder.waiter.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || activeOrder.waiter.email
        : undefined;

      return {
        id: t.id,
        label: t.label,
        floorId: t.floorId,
        floorName: t.floor?.name,
        status: t.status.toLowerCase(), // 'libre', 'ocupada', 'en_cocina'
        waiter: waiterName,
        activeOrder: activeOrder
          ? {
              id: activeOrder.id,
              waiter: waiterName,
              openedAt: activeOrder.openedAt,
              totalAmount: Number(activeOrder.totalAmount),
              rounds: activeOrder.rounds.map((r) => ({
                id: r.id,
                comandaNum: r.comandaNum,
                roundNum: r.roundNum,
                sentAt: r.sentAt,
                lines: r.lines.map((l) => ({
                  id: l.id,
                  productId: l.productId,
                  name: l.productName,
                  price: Number(l.unitPrice),
                  qty: l.quantity,
                  notes: l.notes,
                })),
              })),
            }
          : undefined,
      };
    });
  }

  async createTable(dto: CreateTableDto) {
    const floor = await this.prisma.floor.findUnique({
      where: { id: dto.floorId },
    });
    if (!floor) {
      throw new NotFoundException('El piso especificado no existe');
    }

    const existing = await this.prisma.table.findUnique({
      where: {
        label_floorId: {
          label: dto.label,
          floorId: dto.floorId,
        },
      },
    });

    if (existing) {
      throw new BadRequestException(
        `La mesa '${dto.label}' ya existe en el piso '${floor.name}'`,
      );
    }

    const newTable = await this.prisma.table.create({
      data: {
        label: dto.label,
        floorId: dto.floorId,
        status: TableStatus.FREE,
      },
    });

    return this.getTableDetail(newTable.id);
  }

  async getTableDetail(tableId: number) {
    const tables = await this.getTables();
    const table = tables.find((t) => t.id === tableId);
    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }
    return table;
  }

  async deleteTable(id: number) {
    const table = await this.prisma.table.findUnique({
      where: { id },
      include: {
        orders: {
          where: { status: OrderStatus.OPEN },
        },
      },
    });

    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }

    if (table.status !== TableStatus.FREE || table.orders.length > 0) {
      throw new BadRequestException(
        `No se puede eliminar la mesa '${table.label}' porque se encuentra ocupada o en cocina`,
      );
    }

    return this.prisma.table.delete({ where: { id } });
  }

  async openTable(tableId: number, userId: number) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });
    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }

    let activeOrder = await this.prisma.order.findFirst({
      where: { tableId, status: OrderStatus.OPEN },
    });

    if (!activeOrder) {
      activeOrder = await this.prisma.order.create({
        data: {
          tableId,
          waiterId: userId,
          status: OrderStatus.OPEN,
          totalAmount: 0,
        },
      });
    }

    await this.prisma.table.update({
      where: { id: tableId },
      data: { status: TableStatus.OCCUPIED },
    });

    return this.getTableDetail(tableId);
  }

  async addRound(tableId: number, dto: CreateRoundDto, userId: number) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });
    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }

    let activeOrder = await this.prisma.order.findFirst({
      where: { tableId, status: OrderStatus.OPEN },
      include: { rounds: true },
    });

    if (!activeOrder) {
      activeOrder = await this.prisma.order.create({
        data: {
          tableId,
          waiterId: userId,
          status: OrderStatus.OPEN,
          totalAmount: 0,
        },
        include: { rounds: true },
      });
    }

    const roundNum = activeOrder.rounds.length + 1;
    const comandaNum = 1000 + roundNum;

    // Create Round and Lines
    const round = await this.prisma.orderRound.create({
      data: {
        orderId: activeOrder.id,
        roundNum,
        comandaNum,
      },
    });

    let addedTotal = 0;
    for (const item of dto.lines) {
      const lineSubtotal = item.price * item.quantity;
      addedTotal += lineSubtotal;

      await this.prisma.orderLine.create({
        data: {
          orderId: activeOrder.id,
          roundId: round.id,
          productId: item.productId,
          productName: item.productName,
          unitPrice: item.price,
          quantity: item.quantity,
          notes: item.notes,
          subtotal: lineSubtotal,
        },
      });
    }

    // Update order total and table status to KITCHEN (en_cocina)
    await this.prisma.order.update({
      where: { id: activeOrder.id },
      data: {
        totalAmount: { increment: addedTotal },
      },
    });

    await this.prisma.table.update({
      where: { id: tableId },
      data: { status: TableStatus.KITCHEN },
    });

    return this.getTableDetail(tableId);
  }

  async closeTable(tableId: number, dto: CloseTableDto, userId: number) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });
    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }

    let activeOrder = await this.prisma.order.findFirst({
      where: { tableId, status: OrderStatus.OPEN },
      include: { lines: true },
    });

    if (!activeOrder) {
      activeOrder = await this.prisma.order.create({
        data: {
          tableId,
          waiterId: userId,
          status: OrderStatus.OPEN,
          totalAmount: 0,
        },
        include: { lines: true },
      });
    }

    const totalAmount = Number(activeOrder.totalAmount);

    // Create Payment record
    await this.prisma.payment.create({
      data: {
        orderId: activeOrder.id,
        method: dto.method,
        amount: totalAmount,
        reference: dto.reference,
        comprobanteUrl: dto.comprobanteUrl,
        cashierId: userId,
      },
    });

    // Close Order & Free Table
    await this.prisma.order.update({
      where: { id: activeOrder.id },
      data: {
        status: OrderStatus.CLOSED,
        closedAt: new Date(),
      },
    });

    await this.prisma.table.update({
      where: { id: tableId },
      data: { status: TableStatus.FREE },
    });

    return {
      message: `Mesa ${table.label} cobrada y cerrada exitosamente`,
      totalPaid: totalAmount,
    };
  }
}
