import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async search(query?: string) {
    const where: any = {};
    if (query && query.trim()) {
      const q = query.trim();
      where.OR = [
        { dni: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
      ];
    }

    const customers = await this.prisma.customer.findMany({
      where,
      include: {
        _count: {
          select: { orders: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });

    return customers.map((c) => ({
      id: c.id,
      dni: c.dni,
      name: c.name,
      phone: c.phone,
      email: c.email,
      totalOrders: c._count.orders,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));
  }

  async findById(id: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        orders: {
          include: {
            table: true,
            payments: true,
            lines: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException('Cliente no encontrado');
    }

    const totalSpent = customer.orders
      .filter((o) => o.status === 'CLOSED')
      .reduce((sum, o) => sum + Number(o.totalAmount), 0);

    return {
      ...customer,
      totalSpent,
      totalOrders: customer.orders.length,
    };
  }

  async findByDni(dni: string) {
    return this.prisma.customer.findUnique({
      where: { dni: dni.trim() },
    });
  }

  async upsert(dto: CreateCustomerDto) {
    const cleanDni = dto.dni.trim();
    const cleanName = dto.name.trim();

    return this.prisma.customer.upsert({
      where: { dni: cleanDni },
      update: {
        name: cleanName,
        phone: dto.phone ? dto.phone.trim() : undefined,
        email: dto.email ? dto.email.trim() : undefined,
      },
      create: {
        dni: cleanDni,
        name: cleanName,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
      },
    });
  }
}
