import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStatus, PaymentMethod } from '@prisma/client';

@Injectable()
export class BoxService {
  constructor(private readonly prisma: PrismaService) {}

  async getBoxSummary() {
    const payments = await this.prisma.payment.findMany({
      include: {
        order: {
          include: { table: true, waiter: true },
        },
      },
    });

    const totalRevenue = payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const cashTotal = payments
      .filter((p) => p.method === PaymentMethod.CASH)
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const yapeTotal = payments
      .filter((p) => p.method === PaymentMethod.YAPE)
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const plinTotal = payments
      .filter((p) => p.method === PaymentMethod.PLIN)
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const totalClosedOrders = payments.length;
    const averagePerTable =
      totalClosedOrders > 0 ? totalRevenue / totalClosedOrders : 0;

    return {
      totalRevenue,
      cashTotal,
      yapeTotal,
      plinTotal,
      digitalTotal: yapeTotal + plinTotal,
      averagePerTable,
      totalClosedOrders,
    };
  }

  async getClosedComandas(method?: string, waiterId?: string) {
    const where: any = { status: OrderStatus.CLOSED };

    if (waiterId) {
      where.waiterId = parseInt(waiterId, 10);
    }

    if (method && method.toUpperCase() !== 'TODOS') {
      where.payment = { method: method.toUpperCase() as PaymentMethod };
    }

    const orders = await this.prisma.order.findMany({
      where,
      include: {
        table: { include: { floor: true } },
        waiter: { select: { id: true, firstName: true, lastName: true, email: true } },
        payment: true,
        lines: true,
      },
      orderBy: { closedAt: 'desc' },
    });

    return orders.map((o) => {
      const waiterName = [o.waiter.firstName, o.waiter.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() || o.waiter.email;

      return {
        id: o.id.toString(),
        tableId: o.tableId,
        tableLabel: o.table.label,
        floorName: o.table.floor?.name || 'Piso',
        waiter: waiterName,
        waiterId: o.waiterId,
        total: Number(o.totalAmount),
        closedAt: o.closedAt || o.updatedAt,
        payment: o.payment
          ? {
              method: o.payment.method.toLowerCase(),
              reference: o.payment.reference,
              amount: Number(o.payment.amount),
              paidAt: o.payment.paidAt,
            }
          : undefined,
        lines: o.lines.map((l) => ({
          id: l.id.toString(),
          productId: l.productId,
          name: l.productName,
          price: Number(l.unitPrice),
          qty: l.quantity,
          subtotal: Number(l.subtotal),
          notes: l.notes,
        })),
      };
    });
  }

  async getComandaDetail(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        table: { include: { floor: true } },
        waiter: { select: { id: true, firstName: true, lastName: true, email: true } },
        payment: true,
        lines: true,
      },
    });

    if (!order || order.status !== OrderStatus.CLOSED) {
      throw new NotFoundException('Comanda cerrada no encontrada');
    }

    const waiterName = [order.waiter.firstName, order.waiter.lastName]
      .filter(Boolean)
      .join(' ')
      .trim() || order.waiter.email;

    return {
      id: order.id.toString(),
      tableId: order.tableId,
      tableLabel: order.table.label,
      floorName: order.table.floor?.name || 'Piso',
      waiter: waiterName,
      total: Number(order.totalAmount),
      closedAt: order.closedAt || order.updatedAt,
      payment: order.payment
        ? {
            method: order.payment.method.toLowerCase(),
            reference: order.payment.reference,
            amount: Number(order.payment.amount),
            paidAt: order.payment.paidAt,
          }
        : undefined,
      lines: order.lines.map((l) => ({
        id: l.id.toString(),
        productId: l.productId,
        name: l.productName,
        price: Number(l.unitPrice),
        qty: l.quantity,
        subtotal: Number(l.subtotal),
        notes: l.notes,
      })),
    };
  }
}
