import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CustomerReportData,
  ReportsPdfService,
  SalesReportData,
} from './reports-pdf.service';
import { OrderStatus, PaymentMethod } from '@prisma/client';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdfService: ReportsPdfService,
  ) {}

  private async getBusinessInfo() {
    return {
      name: 'SmartFood',
      subtitle: 'Anticuchería Matías',
      ruc: '20612345678',
      address: 'Estación Bayóvar, San Juan de Lurigancho, Lima',
      phone: '954 321 876',
    };
  }

  private parseDateRange(startDate?: string, endDate?: string) {
    let fromDate: Date;
    let toDate: Date;

    if (startDate) {
      fromDate = new Date(startDate);
      if (isNaN(fromDate.getTime())) {
        fromDate = new Date();
        fromDate.setDate(fromDate.getDate() - 7);
      }
    } else {
      fromDate = new Date();
      fromDate.setDate(fromDate.getDate() - 7);
    }
    fromDate.setHours(0, 0, 0, 0);

    if (endDate) {
      toDate = new Date(endDate);
      if (isNaN(toDate.getTime())) {
        toDate = new Date();
      }
    } else {
      toDate = new Date();
    }
    toDate.setHours(23, 59, 59, 999);

    const pad = (n: number) => n.toString().padStart(2, '0');
    const formatDisplay = (d: Date) =>
      `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

    const now = new Date();
    const generatedAt = `${formatDisplay(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    return {
      fromDate,
      toDate,
      displayFrom: formatDisplay(fromDate),
      displayTo: formatDisplay(toDate),
      generatedAt,
    };
  }

  async getCustomersReport(startDate?: string, endDate?: string): Promise<CustomerReportData> {
    const { fromDate, toDate, displayFrom, displayTo, generatedAt } =
      this.parseDateRange(startDate, endDate);
    const business = await this.getBusinessInfo();

    // Fetch orders in period
    const orders = await this.prisma.order.findMany({
      where: {
        createdAt: {
          gte: fromDate,
          lte: toDate,
        },
      },
      include: {
        customer: true,
        table: { include: { floor: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Grouping by customer
    const customerMap = new Map<
      string,
      {
        name: string;
        dni: string;
        visits: number;
        totalSpent: number;
      }
    >();

    let totalSpentPeriod = 0;
    let finalizedVisits = 0;

    orders.forEach((o) => {
      const isFinalized = o.status === OrderStatus.CLOSED;
      const orderAmount = Number(o.totalAmount);
      if (isFinalized) {
        totalSpentPeriod += orderAmount;
        finalizedVisits += 1;
      }

      const cName = o.customerName || o.customer?.name || 'Cliente sin registro';
      const cDni = o.customerDni || o.customer?.dni || '';
      const key = cDni ? `DNI_${cDni}` : `NAME_${cName}`;

      const existing = customerMap.get(key) || {
        name: cName,
        dni: cDni,
        visits: 0,
        totalSpent: 0,
      };

      existing.visits += 1;
      if (isFinalized) {
        existing.totalSpent += orderAmount;
      }
      customerMap.set(key, existing);
    });

    const customerList = Array.from(customerMap.values());
    customerList.sort((a, b) => b.totalSpent - a.totalSpent);

    const uniqueCustomers = customerList.length;
    const visitsPerCustomer =
      uniqueCustomers > 0 ? (orders.length / uniqueCustomers).toFixed(1) : '0.0';

    let mostFrequent = { name: 'Sin clientes', visits: 0 };
    if (customerList.length > 0) {
      const sortedByVisits = [...customerList].sort((a, b) => b.visits - a.visits);
      mostFrequent = {
        name: sortedByVisits[0].name,
        visits: sortedByVisits[0].visits,
      };
    }

    const pad = (n: number) => n.toString().padStart(2, '0');
    const details = orders.map((o) => {
      const d = o.createdAt;
      const dateStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
      const statusLabel =
        o.status === OrderStatus.CLOSED
          ? 'Finalizada'
          : o.status === OrderStatus.OPEN
            ? 'En atención'
            : 'Cancelada';

      return {
        id: o.id,
        customerName: o.customerName || o.customer?.name || 'Público General',
        customerDni: o.customerDni || o.customer?.dni || '',
        date: dateStr,
        serviceOrTable: `Mesa ${o.table?.label || '-'}`,
        status: statusLabel,
        total: Number(o.totalAmount),
      };
    });

    return {
      business,
      period: {
        from: displayFrom,
        to: displayTo,
        generatedAt,
      },
      summary: {
        uniqueCustomers,
        totalVisits: orders.length,
        visitsPerCustomer,
        totalSpent: totalSpentPeriod,
        mostFrequentCustomer: mostFrequent,
      },
      topCustomers: customerList,
      details,
    };
  }

  async getSalesReport(startDate?: string, endDate?: string): Promise<SalesReportData> {
    const { fromDate, toDate, displayFrom, displayTo, generatedAt } =
      this.parseDateRange(startDate, endDate);
    const business = await this.getBusinessInfo();

    const orders = await this.prisma.order.findMany({
      where: {
        createdAt: {
          gte: fromDate,
          lte: toDate,
        },
      },
      include: {
        customer: true,
        waiter: true,
        table: { include: { floor: true } },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const totalSales = orders.length;
    const finalizedOrders = orders.filter((o) => o.status === OrderStatus.CLOSED);
    const cancelledOrders = orders.filter((o) => o.status === OrderStatus.CANCELLED);

    const finalizedCount = finalizedOrders.length;
    const cancelledCount = cancelledOrders.length;

    const finalizedPercent =
      totalSales > 0 ? `${Math.round((finalizedCount / totalSales) * 100)}%` : '0%';
    const cancelledPercent =
      totalSales > 0 ? `${Math.round((cancelledCount / totalSales) * 100)}%` : '0%';

    const totalRevenue = finalizedOrders.reduce(
      (sum, o) => sum + Number(o.totalAmount),
      0,
    );
    const averageTicket =
      finalizedCount > 0 ? totalRevenue / finalizedCount : 0;

    // Sales by Payment Method
    const methodMap = new Map<string, { count: number; total: number }>();
    methodMap.set('Efectivo', { count: 0, total: 0 });
    methodMap.set('Yape', { count: 0, total: 0 });
    methodMap.set('Plin', { count: 0, total: 0 });

    finalizedOrders.forEach((o) => {
      (o.payments || []).forEach((p) => {
        let key = 'Efectivo';
        if (p.method === PaymentMethod.YAPE) key = 'Yape';
        else if (p.method === PaymentMethod.PLIN) key = 'Plin';

        const curr = methodMap.get(key) || { count: 0, total: 0 };
        curr.count += 1;
        curr.total += Number(p.amount);
        methodMap.set(key, curr);
      });
    });

    const salesByMethodOrStatus = Array.from(methodMap.entries()).map(
      ([name, data]) => ({
        name,
        count: data.count,
        total: data.total,
      }),
    );

    // Sales by Waiter
    const waiterMap = new Map<
      number,
      {
        waiterName: string;
        ordersCount: number;
        finalizedCount: number;
        totalRevenue: number;
      }
    >();

    orders.forEach((o) => {
      const wId = o.waiterId;
      const wName = o.waiter
        ? [o.waiter.firstName, o.waiter.lastName].filter(Boolean).join(' ').trim() ||
          o.waiter.email
        : 'Mozo';

      const existing = waiterMap.get(wId) || {
        waiterName: wName,
        ordersCount: 0,
        finalizedCount: 0,
        totalRevenue: 0,
      };

      existing.ordersCount += 1;
      if (o.status === OrderStatus.CLOSED) {
        existing.finalizedCount += 1;
        existing.totalRevenue += Number(o.totalAmount);
      }
      waiterMap.set(wId, existing);
    });

    const salesByWaiter = Array.from(waiterMap.values()).sort(
      (a, b) => b.totalRevenue - a.totalRevenue,
    );

    const pad = (n: number) => n.toString().padStart(2, '0');
    const details = orders.map((o) => {
      const d = o.createdAt;
      const dateStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
      const statusLabel =
        o.status === OrderStatus.CLOSED
          ? 'Finalizada'
          : o.status === OrderStatus.OPEN
            ? 'Abierta'
            : 'Cancelada';

      const waiterName = o.waiter
        ? [o.waiter.firstName, o.waiter.lastName].filter(Boolean).join(' ').trim() ||
          o.waiter.email
        : 'Mozo';

      return {
        id: o.id,
        date: dateStr,
        customerName: o.customerName || o.customer?.name || 'Público General',
        waiterOrTable: `${waiterName} / Mesa ${o.table?.label || '-'}`,
        serviceOrItems: `Consumo Mesa ${o.table?.label || '-'}`,
        status: statusLabel,
        total: Number(o.totalAmount),
      };
    });

    return {
      business,
      period: {
        from: displayFrom,
        to: displayTo,
        generatedAt,
      },
      summary: {
        totalSales,
        finalizedCount,
        finalizedPercent,
        cancelledCount,
        cancelledPercent,
        totalRevenue,
        averageTicket,
      },
      salesByMethodOrStatus,
      salesByWaiter,
      details,
    };
  }

  async generateCustomersPdf(startDate?: string, endDate?: string): Promise<Buffer> {
    const data = await this.getCustomersReport(startDate, endDate);
    return this.pdfService.generateCustomersReportPdf(data);
  }

  async generateSalesPdf(startDate?: string, endDate?: string): Promise<Buffer> {
    const data = await this.getSalesReport(startDate, endDate);
    return this.pdfService.generateSalesReportPdf(data);
  }
}
