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

    const totalClosedOrders = await this.prisma.order.count({
      where: { status: OrderStatus.CLOSED },
    });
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
      let mappedMethod: PaymentMethod | undefined;
      const upper = method.toUpperCase();
      if (upper === 'EFECTIVO' || upper === 'CASH') mappedMethod = PaymentMethod.CASH;
      else if (upper === 'YAPE') mappedMethod = PaymentMethod.YAPE;
      else if (upper === 'PLIN') mappedMethod = PaymentMethod.PLIN;

      if (mappedMethod) {
        where.payments = { some: { method: mappedMethod } };
      }
    }

    const orders = await this.prisma.order.findMany({
      where,
      include: {
        table: { include: { floor: true } },
        waiter: { select: { id: true, firstName: true, lastName: true, email: true } },
        payments: {
          include: {
            cashier: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
          orderBy: { id: 'asc' },
        },
        lines: true,
      },
      orderBy: { closedAt: 'desc' },
    });

    const allCombinedIds = Array.from(
      new Set(orders.flatMap((o) => o.combinedTableIds || [])),
    );
    const combinedTables =
      allCombinedIds.length > 0
        ? await this.prisma.table.findMany({
            where: { id: { in: allCombinedIds } },
            select: { id: true, label: true },
          })
        : [];
    const tableMap = new Map(combinedTables.map((t) => [t.id, t.label]));

    return orders.map((o) => {
      const waiterName = [o.waiter.firstName, o.waiter.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() || o.waiter.email;

      const firstCashier = o.payments?.[0]?.cashier;
      const cashierName = firstCashier
        ? ([firstCashier.firstName, firstCashier.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || firstCashier.email)
        : 'Cajero';

      let displayTableLabel = o.table.label;
      if (o.combinedTableIds && o.combinedTableIds.length > 1) {
        const labels = o.combinedTableIds
          .map((id) => tableMap.get(id))
          .filter(Boolean);
        if (labels.length > 0) {
          displayTableLabel = labels.join(' + ');
        }
      }

      const mappedPayments = (o.payments || []).map((p) => {
        const pCashier = p.cashier
          ? [p.cashier.firstName, p.cashier.lastName].filter(Boolean).join(' ').trim() || p.cashier.email
          : 'Cajero';
        return {
          id: p.id,
          method: p.method.toLowerCase(),
          reference: p.reference,
          securityCode: p.securityCode,
          operationDate: (p as any).operationDate,
          amount: Number(p.amount),
          receivedAmount: p.receivedAmount != null ? Number(p.receivedAmount) : Number(p.amount),
          changeAmount: p.changeAmount != null ? Number(p.changeAmount) : 0,
          cashierName: pCashier,
          paidAt: p.paidAt,
        };
      });

      const primaryPayment = mappedPayments[0] || undefined;

      return {
        id: o.id.toString(),
        tableId: o.tableId,
        tableLabel: displayTableLabel,
        floorName: o.table.floor?.name || 'Piso',
        waiter: waiterName,
        waiterId: o.waiterId,
        cashierName,
        isGrouped: o.combinedTableIds && o.combinedTableIds.length > 1,
        total: Number(o.totalAmount),
        closedAt: o.closedAt || o.updatedAt,
        payment: primaryPayment,
        payments: mappedPayments,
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
        payments: {
          include: {
            cashier: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
          orderBy: { id: 'asc' },
        },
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

    const mappedPayments = (order.payments || []).map((p) => {
      const pCashier = p.cashier
        ? [p.cashier.firstName, p.cashier.lastName].filter(Boolean).join(' ').trim() || p.cashier.email
        : 'Cajero';
      return {
        id: p.id,
        method: p.method.toLowerCase(),
        reference: p.reference,
        securityCode: p.securityCode,
        operationDate: (p as any).operationDate,
        amount: Number(p.amount),
        receivedAmount: p.receivedAmount != null ? Number(p.receivedAmount) : undefined,
        changeAmount: p.changeAmount != null ? Number(p.changeAmount) : undefined,
        cashierName: pCashier,
        paidAt: p.paidAt,
      };
    });

    const primaryPayment = mappedPayments[0] || undefined;

    return {
      id: order.id.toString(),
      tableId: order.tableId,
      tableLabel: order.table.label,
      floorName: order.table.floor?.name || 'Piso',
      waiter: waiterName,
      total: Number(order.totalAmount),
      closedAt: order.closedAt || order.updatedAt,
      payment: primaryPayment,
      payments: mappedPayments,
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

