import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStatus, PaymentMethod } from '@prisma/client';

@Injectable()
export class BoxService {
  private readonly logger = new Logger(BoxService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getBoxSummary() {
    const payments = await this.prisma.payment.findMany({
      where: {
        order: {
          isArchived: false,
        },
      },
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
      where: { status: OrderStatus.CLOSED, isArchived: false },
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
    const where: any = { status: OrderStatus.CLOSED, isArchived: false };

    if (waiterId) {
      where.waiterId = parseInt(waiterId, 10);
    }

    if (method && method.toUpperCase() !== 'TODOS') {
      let mappedMethod: PaymentMethod | undefined;
      const upper = method.toUpperCase();
      if (upper === 'EFECTIVO' || upper === 'CASH')
        mappedMethod = PaymentMethod.CASH;
      else if (upper === 'YAPE') mappedMethod = PaymentMethod.YAPE;
      else if (upper === 'PLIN') mappedMethod = PaymentMethod.PLIN;

      if (mappedMethod) {
        where.payments = { some: { method: mappedMethod } };
      }
    }

    const orders = await this.prisma.order.findMany({
      where,
      include: {
        customer: true,
        table: { include: { floor: true } },
        waiter: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        payments: {
          include: {
            cashier: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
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
      const waiterName =
        [o.waiter.firstName, o.waiter.lastName]
          .filter(Boolean)
          .join(' ')
          .trim() || o.waiter.email;

      const firstCashier = o.payments?.[0]?.cashier;
      const cashierName = firstCashier
        ? [firstCashier.firstName, firstCashier.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || firstCashier.email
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
          ? [p.cashier.firstName, p.cashier.lastName]
              .filter(Boolean)
              .join(' ')
              .trim() || p.cashier.email
          : 'Cajero';
        return {
          id: p.id,
          method: p.method.toLowerCase(),
          reference: p.reference,
          securityCode: p.securityCode,
          operationDate: (p as any).operationDate,
          amount: Number(p.amount),
          receivedAmount:
            p.receivedAmount != null
              ? Number(p.receivedAmount)
              : Number(p.amount),
          changeAmount: p.changeAmount != null ? Number(p.changeAmount) : 0,
          cashierName: pCashier,
          paidAt: p.paidAt,
        };
      });

      const primaryPayment = mappedPayments[0] || undefined;

      const customerObj = o.customer
        ? {
            id: o.customer.id,
            dni: o.customer.dni,
            name: o.customer.name,
            phone: o.customer.phone,
            email: o.customer.email,
          }
        : o.customerName
          ? {
              id: o.customerId || 0,
              dni: o.customerDni || '',
              name: o.customerName,
            }
          : undefined;

      return {
        id: o.id.toString(),
        tableId: o.tableId,
        tableLabel: displayTableLabel,
        floorName: o.table.floor?.name || 'Piso',
        waiter: waiterName,
        waiterId: o.waiterId,
        customer: customerObj,
        customerName: o.customerName || o.customer?.name,
        customerDni: o.customerDni || o.customer?.dni,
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
        customer: true,
        table: { include: { floor: true } },
        waiter: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        payments: {
          include: {
            cashier: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { id: 'asc' },
        },
        lines: true,
      },
    });

    if (!order || order.status !== OrderStatus.CLOSED) {
      throw new NotFoundException('Comanda cerrada no encontrada');
    }

    const waiterName =
      [order.waiter.firstName, order.waiter.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() || order.waiter.email;

    const customerObj = order.customer
      ? {
          id: order.customer.id,
          dni: order.customer.dni,
          name: order.customer.name,
          phone: order.customer.phone,
          email: order.customer.email,
        }
      : order.customerName
        ? {
            id: order.customerId || 0,
            dni: order.customerDni || '',
            name: order.customerName,
          }
        : undefined;

    const mappedPayments = (order.payments || []).map((p) => {
      const pCashier = p.cashier
        ? [p.cashier.firstName, p.cashier.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || p.cashier.email
        : 'Cajero';
      return {
        id: p.id,
        method: p.method.toLowerCase(),
        reference: p.reference,
        securityCode: p.securityCode,
        operationDate: (p as any).operationDate,
        amount: Number(p.amount),
        receivedAmount:
          p.receivedAmount != null ? Number(p.receivedAmount) : undefined,
        changeAmount:
          p.changeAmount != null ? Number(p.changeAmount) : undefined,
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
      customer: customerObj,
      customerName: order.customerName || order.customer?.name,
      customerDni: order.customerDni || order.customer?.dni,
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

  /**
   * Vacía la caja actual, guarda el historial de manera oculta en BoxArchive
   * y marca las órdenes cerradas como archivadas para reiniciar los contadores y las mesas a 0.
   */
  async archiveAndResetBox(resetType: 'MANUAL' | 'CRON_MIDNIGHT' = 'MANUAL') {
    const activeOrders = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.CLOSED,
        isArchived: false,
      },
      include: {
        table: { include: { floor: true } },
        waiter: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        payments: {
          include: {
            cashier: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
          orderBy: { id: 'asc' },
        },
        rounds: {
          include: { lines: true },
          orderBy: { roundNum: 'asc' },
        },
        lines: true,
      },
      orderBy: { closedAt: 'asc' },
    });

    const summary = await this.getBoxSummary();

    const snapshotData = {
      summary,
      archivedAt: new Date().toISOString(),
      resetType,
      ordersCount: activeOrders.length,
      orders: activeOrders.map((o) => ({
        id: o.id,
        tableId: o.tableId,
        tableLabel: o.table.label,
        floorName: o.table.floor?.name || 'Piso',
        waiterId: o.waiterId,
        waiterName:
          [o.waiter.firstName, o.waiter.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || o.waiter.email,
        totalAmount: Number(o.totalAmount),
        openedAt: o.openedAt,
        closedAt: o.closedAt,
        combinedTableIds: o.combinedTableIds,
        payments: o.payments.map((p) => ({
          id: p.id,
          method: p.method,
          amount: Number(p.amount),
          receivedAmount:
            p.receivedAmount != null ? Number(p.receivedAmount) : undefined,
          changeAmount:
            p.changeAmount != null ? Number(p.changeAmount) : undefined,
          reference: p.reference,
          securityCode: p.securityCode,
          operationDate: p.operationDate,
          paidAt: p.paidAt,
          cashierName: p.cashier
            ? [p.cashier.firstName, p.cashier.lastName]
                .filter(Boolean)
                .join(' ')
                .trim() || p.cashier.email
            : 'Cajero',
        })),
        lines: o.lines.map((l) => ({
          id: l.id,
          productId: l.productId,
          productName: l.productName,
          unitPrice: Number(l.unitPrice),
          quantity: l.quantity,
          subtotal: Number(l.subtotal),
          notes: l.notes,
        })),
      })),
    };

    let archiveRecord: any = null;
    if (activeOrders.length > 0 || summary.totalRevenue > 0) {
      archiveRecord = await this.prisma.boxArchive.create({
        data: {
          resetType,
          totalRevenue: summary.totalRevenue,
          cashTotal: summary.cashTotal,
          yapeTotal: summary.yapeTotal,
          plinTotal: summary.plinTotal,
          digitalTotal: summary.digitalTotal,
          totalClosedOrders: summary.totalClosedOrders,
          snapshotData: snapshotData as any,
        },
      });

      await this.prisma.order.updateMany({
        where: {
          status: OrderStatus.CLOSED,
          isArchived: false,
        },
        data: {
          isArchived: true,
          archivedAt: new Date(),
        },
      });
    }

    return {
      message: 'Caja vaciada e historial archivado con éxito',
      archivedOrdersCount: activeOrders.length,
      totalRevenueArchived: summary.totalRevenue,
      archiveId: archiveRecord ? archiveRecord.id : null,
      resetType,
      timestamp: new Date(),
    };
  }

  /**
   * Tarea programada automática: se ejecuta todas las noches a las 00:00 (12:00 AM medianoche)
   * para archivar y vaciar la caja del día.
   */
  @Cron('0 0 * * *', {
    name: 'midnight-box-reset',
    timeZone: 'America/Lima',
  })
  async handleMidnightCronReset() {
    this.logger.log(
      '⏰ Ejecutando vaciado y archivado diario de caja (00:00 Medianoche)...',
    );
    try {
      const res = await this.archiveAndResetBox('CRON_MIDNIGHT');
      this.logger.log(
        `✅ Vaciado automático de medianoche completado: ${res.archivedOrdersCount} comandas archivadas (S/ ${res.totalRevenueArchived}).`,
      );
    } catch (error) {
      this.logger.error(
        '❌ Error en el vaciado automático de medianoche:',
        error,
      );
    }
  }

  /**
   * Recupera los archivos históricos ocultos (para cambios/reportes futuros)
   */
  async getArchives() {
    return this.prisma.boxArchive.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }
}
