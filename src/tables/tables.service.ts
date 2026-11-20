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
import { CombineTablesDto } from './dto/combine-tables.dto';
import { OpenTableDto } from './dto/open-table.dto';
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

  // Combine Tables
  async combineTables(dto: CombineTablesDto, userId: number) {
    if (dto.mainTableId === dto.joinedTableId) {
      throw new BadRequestException(
        'No se puede combinar una mesa consigo misma',
      );
    }

    const [mainTable, joinedTable] = await Promise.all([
      this.prisma.table.findUnique({ where: { id: dto.mainTableId } }),
      this.prisma.table.findUnique({ where: { id: dto.joinedTableId } }),
    ]);

    if (!mainTable || !joinedTable) {
      throw new NotFoundException('Una o ambas mesas no fueron encontradas');
    }

    // Assign parentTableId on joinedTable
    await this.prisma.table.update({
      where: { id: joinedTable.id },
      data: {
        parentTableId: mainTable.id,
        status: TableStatus.OCCUPIED,
      },
    });

    if (mainTable.status === TableStatus.FREE) {
      await this.prisma.table.update({
        where: { id: mainTable.id },
        data: { status: TableStatus.OCCUPIED },
      });
    }

    // Ensure active order exists on mainTable and contains combinedTableIds
    let activeOrder = await this.prisma.order.findFirst({
      where: { tableId: mainTable.id, status: OrderStatus.OPEN },
    });

    if (!activeOrder) {
      activeOrder = await this.prisma.order.create({
        data: {
          tableId: mainTable.id,
          waiterId: userId,
          status: OrderStatus.OPEN,
          totalAmount: 0,
          combinedTableIds: [mainTable.id, joinedTable.id],
        },
      });
    } else {
      const combined = Array.from(
        new Set([
          ...(activeOrder.combinedTableIds || []),
          mainTable.id,
          joinedTable.id,
        ]),
      );
      await this.prisma.order.update({
        where: { id: activeOrder.id },
        data: { combinedTableIds: combined },
      });
    }

    // If joinedTable had an active order, transfer lines to mainTable's order
    const joinedOrder = await this.prisma.order.findFirst({
      where: { tableId: joinedTable.id, status: OrderStatus.OPEN },
      include: { lines: true },
    });

    if (joinedOrder && joinedOrder.lines.length > 0) {
      for (const line of joinedOrder.lines) {
        await this.prisma.orderLine.update({
          where: { id: line.id },
          data: { orderId: activeOrder.id },
        });
      }
      await this.prisma.order.update({
        where: { id: activeOrder.id },
        data: {
          totalAmount: { increment: Number(joinedOrder.totalAmount) },
        },
      });
      await this.prisma.order.delete({ where: { id: joinedOrder.id } });
    }

    return this.getTableDetail(mainTable.id);
  }

  // Uncombine Table
  async uncombineTable(tableId: number) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
      include: { joinedTables: true, parentTable: true },
    });
    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }

    // 1. Remove parentTableId from target table
    await this.prisma.table.update({
      where: { id: tableId },
      data: {
        parentTableId: null,
        status: TableStatus.FREE,
      },
    });

    // 2. Remove parentTableId from all child tables joined to this table
    const joinedTables = await this.prisma.table.findMany({
      where: { parentTableId: tableId },
    });

    for (const child of joinedTables) {
      await this.prisma.table.update({
        where: { id: child.id },
        data: {
          parentTableId: null,
          status: TableStatus.FREE,
        },
      });
    }

    // 3. If this table was a child of another parent, check if parent still has children
    if (table.parentTableId) {
      const remainingChildren = await this.prisma.table.count({
        where: { parentTableId: table.parentTableId },
      });
      if (remainingChildren === 0) {
        const parentActiveOrder = await this.prisma.order.findFirst({
          where: { tableId: table.parentTableId, status: OrderStatus.OPEN },
        });
        if (!parentActiveOrder) {
          await this.prisma.table.update({
            where: { id: table.parentTableId },
            data: { status: TableStatus.FREE },
          });
        }
      }
    }

    return { message: `Mesa ${table.label} desagrupada exitosamente` };
  }

  // Get Table History (Independiente per table, showing shared orders if combined)
  async getTableHistory(tableId: number, period: string = 'today') {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });
    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
    const sevenDaysAgo = new Date(startOfToday.getTime() - 6 * 86400000);

    const where: any = {
      status: OrderStatus.CLOSED,
      isArchived: false,
      OR: [{ tableId }, { combinedTableIds: { has: tableId } }],
    };

    if (period === 'today') {
      where.closedAt = { gte: startOfToday };
    } else if (period === 'yesterday') {
      where.closedAt = { gte: startOfYesterday, lt: startOfToday };
    } else if (period === 'week') {
      where.closedAt = { gte: sevenDaysAgo };
    }

    const closedOrders = await this.prisma.order.findMany({
      where,
      include: {
        table: { select: { id: true, label: true } },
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
      orderBy: { closedAt: 'desc' },
    });

    const allCombinedIds = Array.from(
      new Set(closedOrders.flatMap((o) => o.combinedTableIds || [])),
    );
    const combinedTablesMap =
      allCombinedIds.length > 0
        ? await this.prisma.table.findMany({
            where: { id: { in: allCombinedIds } },
            select: { id: true, label: true },
          })
        : [];
    const tableMap = new Map(combinedTablesMap.map((t) => [t.id, t.label]));

    return closedOrders.map((o) => {
      const waiterName = o.waiter
        ? [o.waiter.firstName, o.waiter.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || o.waiter.email
        : 'Garzón';
      const firstCashier = o.payments?.[0]?.cashier;
      const cashierName = firstCashier
        ? [firstCashier.firstName, firstCashier.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || firstCashier.email
        : 'Cajero';

      const isGrouped = o.combinedTableIds && o.combinedTableIds.length > 1;

      let displayTableLabel = o.table.label;
      if (isGrouped) {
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
          method: p.method,
          amount: Number(p.amount),
          receivedAmount: p.receivedAmount
            ? Number(p.receivedAmount)
            : undefined,
          changeAmount: p.changeAmount ? Number(p.changeAmount) : undefined,
          reference: p.reference,
          securityCode: p.securityCode,
          operationDate: (p as any).operationDate,
          cashierName: pCashier,
          paidAt: p.paidAt,
        };
      });

      const primaryPayment = mappedPayments[0] || undefined;

      return {
        id: o.id,
        tableId: o.tableId,
        tableLabel: displayTableLabel,
        isGrouped,
        combinedTableIds: o.combinedTableIds,
        openedAt: o.openedAt,
        closedAt: o.closedAt || o.createdAt,
        totalAmount: Number(o.totalAmount),
        waiterName,
        cashierName,
        payment: primaryPayment,
        payments: mappedPayments,
        lines: o.lines.map((l) => ({
          id: l.id,
          productId: l.productId,
          productName: l.productName,
          unitPrice: Number(l.unitPrice),
          quantity: l.quantity,
          subtotal: Number(l.subtotal),
          notes: l.notes,
        })),
      };
    });
  }

  // Tables
  async getTables(floorId?: number) {
    const where = floorId ? { floorId } : {};
    const tables = await this.prisma.table.findMany({
      where,
      include: {
        floor: true,
        parentTable: { select: { id: true, label: true } },
        joinedTables: { select: { id: true, label: true } },
        orders: {
          where: { status: OrderStatus.OPEN },
          include: {
            customer: true,
            waiter: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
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

      const customerObj =
        activeOrder?.customer ||
        (activeOrder?.customerName
          ? {
              id: activeOrder.customerId || 0,
              dni: activeOrder.customerDni || '',
              name: activeOrder.customerName || '',
            }
          : undefined);

      return {
        id: t.id,
        label: t.label,
        floorId: t.floorId,
        floorName: t.floor?.name,
        status: t.status.toLowerCase(), // 'libre', 'ocupada', 'en_cocina'
        parentTableId: t.parentTableId,
        parentTableLabel: t.parentTable?.label,
        joinedTables: t.joinedTables.map((j) => ({ id: j.id, label: j.label })),
        waiter: waiterName,
        customer: customerObj,
        customerName: activeOrder?.customerName || activeOrder?.customer?.name,
        customerDni: activeOrder?.customerDni || activeOrder?.customer?.dni,
        activeOrder: activeOrder
          ? {
              id: activeOrder.id,
              waiter: waiterName,
              customer: customerObj,
              customerName:
                activeOrder.customerName || activeOrder.customer?.name,
              customerDni:
                activeOrder.customerDni || activeOrder.customer?.dni,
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

  async openTable(
    tableId: number,
    dto: OpenTableDto | undefined,
    userId: number,
  ) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });
    if (!table) {
      throw new NotFoundException('Mesa no encontrada');
    }

    let customerId: number | null = null;
    let customerName: string | null = null;
    let customerDni: string | null = null;

    if (dto?.customerDni && dto?.customerName) {
      customerDni = dto.customerDni.trim();
      customerName = dto.customerName.trim();
      const customer = await this.prisma.customer.upsert({
        where: { dni: customerDni },
        update: {
          name: customerName,
          ...(dto.customerPhone ? { phone: dto.customerPhone.trim() } : {}),
          ...(dto.customerEmail ? { email: dto.customerEmail.trim() } : {}),
        },
        create: {
          dni: customerDni,
          name: customerName,
          phone: dto.customerPhone?.trim() || null,
          email: dto.customerEmail?.trim() || null,
        },
      });
      customerId = customer.id;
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
          customerId,
          customerName,
          customerDni,
        },
      });
    } else if (customerId) {
      activeOrder = await this.prisma.order.update({
        where: { id: activeOrder.id },
        data: {
          customerId,
          customerName,
          customerDni,
        },
      });
    }

    await this.prisma.table.update({
      where: { id: tableId },
      data: { status: TableStatus.OCCUPIED },
    });

    return this.getTableDetail(tableId);
  }

  async updateTableCustomer(tableId: number, dto: OpenTableDto) {
    const activeOrder = await this.prisma.order.findFirst({
      where: { tableId, status: OrderStatus.OPEN },
    });
    if (!activeOrder) {
      throw new NotFoundException('No hay comanda abierta en esta mesa');
    }

    let customerId: number | null = null;
    let customerName: string | null = null;
    let customerDni: string | null = null;

    if (dto?.customerDni && dto?.customerName) {
      customerDni = dto.customerDni.trim();
      customerName = dto.customerName.trim();
      const customer = await this.prisma.customer.upsert({
        where: { dni: customerDni },
        update: {
          name: customerName,
          ...(dto.customerPhone ? { phone: dto.customerPhone.trim() } : {}),
          ...(dto.customerEmail ? { email: dto.customerEmail.trim() } : {}),
        },
        create: {
          dni: customerDni,
          name: customerName,
          phone: dto.customerPhone?.trim() || null,
          email: dto.customerEmail?.trim() || null,
        },
      });
      customerId = customer.id;
    }

    await this.prisma.order.update({
      where: { id: activeOrder.id },
      data: {
        customerId,
        customerName,
        customerDni,
      },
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

    // Save any draft lines passed in payload if order has no lines
    if (dto.lines && dto.lines.length > 0 && activeOrder.lines.length === 0) {
      const defaultProduct = await this.prisma.product.findFirst({
        select: { id: true },
      });
      const defaultPid = defaultProduct?.id || 1;

      for (const line of dto.lines) {
        const pName = line.productName || (line as any).name || 'Producto';
        const uPrice = Number(line.unitPrice ?? (line as any).price ?? 0);
        const qty = Number(line.quantity ?? (line as any).qty ?? 1);
        const subtotal = uPrice * qty;
        const pid = line.productId ? Number(line.productId) : defaultPid;
        await this.prisma.orderLine.create({
          data: {
            orderId: activeOrder.id,
            productId: pid,
            productName: pName,
            unitPrice: uPrice,
            quantity: qty,
            subtotal,
            notes: line.notes,
          },
        });
      }
      // Re-fetch activeOrder lines
      const refetchedOrder = await this.prisma.order.findFirst({
        where: { id: activeOrder.id },
        include: { lines: true },
      });
      if (refetchedOrder) {
        activeOrder = refetchedOrder;
      }
    }

    const orderLines = activeOrder.lines || [];

    // Calculate final total amount from order lines
    const linesTotal = orderLines.reduce(
      (sum, l) => sum + Number(l.subtotal),
      0,
    );

    let finalTotal = linesTotal;
    if (finalTotal === 0 && dto.amount && dto.amount > 0) {
      finalTotal = dto.amount;
    } else if (finalTotal === 0 && Number(activeOrder.totalAmount) > 0) {
      finalTotal = Number(activeOrder.totalAmount);
    }

    const helperMapMethod = (method: any): PaymentMethod => {
      const upperMethod = String(method || '').toUpperCase();
      if (upperMethod === 'EFECTIVO' || upperMethod === 'CASH')
        return PaymentMethod.CASH;
      if (upperMethod === 'YAPE') return PaymentMethod.YAPE;
      if (upperMethod === 'PLIN') return PaymentMethod.PLIN;
      return PaymentMethod.CASH;
    };

    // If multiple payments are provided
    if (dto.payments && dto.payments.length > 0) {
      let sumPayments = 0;
      for (const p of dto.payments) {
        const pAmount = Number(p.amount) || 0;
        sumPayments += pAmount;
        await this.prisma.payment.create({
          data: {
            orderId: activeOrder.id,
            method: helperMapMethod(p.method),
            amount: pAmount,
            receivedAmount:
              p.receivedAmount != null ? Number(p.receivedAmount) : undefined,
            changeAmount:
              p.changeAmount != null ? Number(p.changeAmount) : undefined,
            reference: p.reference,
            securityCode: p.securityCode,
            operationDate: p.operationDate,
            cashierId: userId,
          },
        });
      }
      if (finalTotal === 0 || sumPayments > finalTotal) {
        finalTotal = sumPayments;
      }
    } else {
      // Single payment fallback
      const mappedMethod = helperMapMethod(dto.method);
      await this.prisma.payment.create({
        data: {
          orderId: activeOrder.id,
          method: mappedMethod,
          amount: finalTotal,
          receivedAmount:
            dto.receivedAmount != null ? Number(dto.receivedAmount) : undefined,
          changeAmount:
            dto.changeAmount != null ? Number(dto.changeAmount) : undefined,
          reference: dto.reference,
          securityCode: dto.securityCode,
          operationDate: dto.operationDate,
          cashierId: userId,
        },
      });
    }

    // If customer data is provided in dto, link customer to order
    let finalCustomerId = activeOrder.customerId;
    let finalCustomerName = activeOrder.customerName;
    let finalCustomerDni = activeOrder.customerDni;

    if (dto.customerId) {
      finalCustomerId = dto.customerId;
    }
    if (dto.customerDni && dto.customerName) {
      finalCustomerDni = dto.customerDni.trim();
      finalCustomerName = dto.customerName.trim();
      const cust = await this.prisma.customer.upsert({
        where: { dni: finalCustomerDni },
        update: { name: finalCustomerName },
        create: { dni: finalCustomerDni, name: finalCustomerName },
      });
      finalCustomerId = cust.id;
    }

    // Close Order & Free Table
    await this.prisma.order.update({
      where: { id: activeOrder.id },
      data: {
        status: OrderStatus.CLOSED,
        totalAmount: finalTotal,
        closedAt: new Date(),
        customerId: finalCustomerId,
        customerName: finalCustomerName,
        customerDni: finalCustomerDni,
      },
    });

    await this.prisma.table.update({
      where: { id: tableId },
      data: { status: TableStatus.FREE },
    });

    return {
      message: `Mesa ${table.label} cobrada y cerrada exitosamente`,
      totalPaid: finalTotal,
    };
  }
}
