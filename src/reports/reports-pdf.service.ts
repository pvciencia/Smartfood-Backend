import { Injectable } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

export interface CustomerReportData {
  business: {
    name: string;
    subtitle: string;
    ruc: string;
    address: string;
    phone: string;
  };
  period: {
    from: string;
    to: string;
    generatedAt: string;
  };
  summary: {
    uniqueCustomers: number;
    totalVisits: number;
    visitsPerCustomer: string;
    totalSpent: number;
    mostFrequentCustomer: {
      name: string;
      visits: number;
    };
  };
  topCustomers: {
    name: string;
    dni: string;
    visits: number;
    totalSpent: number;
  }[];
  details: {
    id: number | string;
    customerName: string;
    customerDni: string;
    date: string;
    serviceOrTable: string;
    status: string;
    total: number;
  }[];
}

export interface SalesReportData {
  business: {
    name: string;
    subtitle: string;
    ruc: string;
    address: string;
    phone: string;
  };
  period: {
    from: string;
    to: string;
    generatedAt: string;
  };
  summary: {
    totalSales: number;
    finalizedCount: number;
    finalizedPercent: string;
    cancelledCount: number;
    cancelledPercent: string;
    totalRevenue: number;
    averageTicket: number;
  };
  salesByMethodOrStatus: {
    name: string;
    count: number;
    total: number;
  }[];
  salesByWaiter: {
    waiterName: string;
    ordersCount: number;
    finalizedCount: number;
    totalRevenue: number;
  }[];
  details: {
    id: number | string;
    date: string;
    customerName: string;
    waiterOrTable: string;
    serviceOrItems: string;
    status: string;
    total: number;
  }[];
}

@Injectable()
export class ReportsPdfService {
  private primaryColor = '#F39200'; // Amber/Gold brand color
  private darkBgColor = '#121212'; // Dark charcoal header background
  private cardBgColor = '#FAFAFA';
  private cardBorderColor = '#E5E7EB';
  private textColor = '#18181B';
  private mutedColor = '#71717A';

  async generateCustomersReportPdf(data: CustomerReportData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 28, bottom: 35, left: 28, right: 28 },
        bufferPages: true,
        autoFirstPage: true,
      });

      const buffers: Buffer[] = [];
      doc.on('data', (c: Buffer) => buffers.push(c));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', (err: any) => reject(err));

      const pageWidth = doc.page.width;
      const leftMargin = 28;
      const rightMargin = pageWidth - 28;
      const contentWidth = rightMargin - leftMargin;

      // 1. Header Banner
      this.drawHeaderBanner(doc, data.business, leftMargin, contentWidth);

      // 2. Report Subheader
      let currentY = 126;
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(this.primaryColor)
        .text('REPORTE', leftMargin, currentY, { characterSpacing: 1 });

      currentY += 12;
      doc
        .font('Helvetica-Bold')
        .fontSize(18)
        .fillColor(this.textColor)
        .text('Clientes', leftMargin, currentY);

      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('Periodo: ', rightMargin - 220, currentY, { continued: true })
        .fillColor(this.mutedColor)
        .text(`${data.period.from} al ${data.period.to}`)
        .fillColor(this.textColor)
        .text('Generado: ', rightMargin - 220, currentY + 12, { continued: true })
        .fillColor(this.mutedColor)
        .text(data.period.generatedAt);

      currentY += 32;

      // 3. Section: RESUMEN DEL PERIODO
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('RESUMEN DEL PERIODO', leftMargin, currentY);

      currentY += 14;

      // 4 KPI Cards
      const cardWidth = (contentWidth - 24) / 4;
      const cardHeight = 54;

      const kpis = [
        {
          title: 'CLIENTES ÚNICOS',
          val: `${data.summary.uniqueCustomers}`,
          sub: 'atendidos en el periodo',
        },
        {
          title: 'VISITAS / PEDIDOS',
          val: `${data.summary.totalVisits}`,
          sub: `${data.summary.visitsPerCustomer} por cliente`,
        },
        {
          title: 'GASTO TOTAL',
          val: `S/ ${data.summary.totalSpent.toFixed(2)}`,
          sub: 'pedidos finalizados',
        },
        {
          title: 'CLIENTE FRECUENTE',
          val: data.summary.mostFrequentCustomer.name || 'Sin datos',
          sub: `${data.summary.mostFrequentCustomer.visits} visitas`,
        },
      ];

      kpis.forEach((kpi, idx) => {
        const x = leftMargin + idx * (cardWidth + 8);
        this.drawKpiCard(doc, x, currentY, cardWidth, cardHeight, kpi);
      });

      currentY += cardHeight + 18;

      // 4. Section: TOP 10 CLIENTES POR GASTO
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('TOP 10 CLIENTES POR GASTO', leftMargin, currentY);

      currentY += 12;

      const topCols = [
        { label: 'CLIENTE', width: contentWidth * 0.5, align: 'left' },
        { label: 'VISITAS', width: contentWidth * 0.25, align: 'center' },
        { label: 'GASTO', width: contentWidth * 0.25, align: 'right' },
      ];

      currentY = this.drawTableHeader(doc, topCols, leftMargin, currentY);

      const topRows = data.topCustomers.slice(0, 10);
      if (topRows.length === 0) {
        currentY = this.drawEmptyRow(doc, 'No se registraron consumos en el periodo', leftMargin, currentY, contentWidth);
      } else {
        topRows.forEach((c, idx) => {
          const isEven = idx % 2 === 0;
          const displayLabel = c.dni ? `${c.name} (${c.dni})` : c.name;
          currentY = this.drawTableRow(
            doc,
            [
              { text: displayLabel, width: contentWidth * 0.5, align: 'left' },
              { text: `${c.visits}`, width: contentWidth * 0.25, align: 'center' },
              { text: `S/ ${c.totalSpent.toFixed(2)}`, width: contentWidth * 0.25, align: 'right' },
            ],
            leftMargin,
            currentY,
            contentWidth,
            isEven
          );
        });
      }

      currentY += 18;

      // 5. Section: DETALLE DE CONSUMOS
      if (currentY > 680) {
        doc.addPage();
        currentY = 35;
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('DETALLE', leftMargin, currentY);

      currentY += 12;

      const detailCols = [
        { label: 'CLIENTE', width: contentWidth * 0.32, align: 'left' },
        { label: 'FECHA', width: contentWidth * 0.18, align: 'center' },
        { label: 'MESA / CONSUMO', width: contentWidth * 0.22, align: 'left' },
        { label: 'ESTADO', width: contentWidth * 0.14, align: 'center' },
        { label: 'TOTAL', width: contentWidth * 0.14, align: 'right' },
      ];

      currentY = this.drawTableHeader(doc, detailCols, leftMargin, currentY);

      if (data.details.length === 0) {
        currentY = this.drawEmptyRow(doc, 'Sin registros detallados para mostrar', leftMargin, currentY, contentWidth);
      } else {
        data.details.forEach((item, idx) => {
          if (currentY > 740) {
            doc.addPage();
            currentY = 35;
            currentY = this.drawTableHeader(doc, detailCols, leftMargin, currentY);
          }
          const isEven = idx % 2 === 0;
          currentY = this.drawTableRow(
            doc,
            [
              { text: item.customerName, width: contentWidth * 0.32, align: 'left' },
              { text: item.date, width: contentWidth * 0.18, align: 'center' },
              { text: item.serviceOrTable, width: contentWidth * 0.22, align: 'left' },
              { text: item.status, width: contentWidth * 0.14, align: 'center' },
              { text: `S/ ${item.total.toFixed(2)}`, width: contentWidth * 0.14, align: 'right' },
            ],
            leftMargin,
            currentY,
            contentWidth,
            isEven
          );
        });
      }

      // Summary note below detail
      currentY += 14;
      if (currentY > 750) {
        doc.addPage();
        currentY = 35;
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(this.textColor)
        .text(`GASTO TOTAL S/ ${data.summary.totalSpent.toFixed(2)}`, leftMargin, currentY);

      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(this.mutedColor)
        .text(
          'El gasto total corresponde solo a las comandas y pedidos finalizados.',
          leftMargin,
          currentY + 12
        );

      // Add Headers & Footers on all pages
      this.applyFootersAndPageNumbers(doc, data.business.name);

      doc.end();
    });
  }

  async generateSalesReportPdf(data: SalesReportData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 28, bottom: 35, left: 28, right: 28 },
        bufferPages: true,
        autoFirstPage: true,
      });

      const buffers: Buffer[] = [];
      doc.on('data', (c: Buffer) => buffers.push(c));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', (err: any) => reject(err));

      const pageWidth = doc.page.width;
      const leftMargin = 28;
      const rightMargin = pageWidth - 28;
      const contentWidth = rightMargin - leftMargin;

      // 1. Header Banner
      this.drawHeaderBanner(doc, data.business, leftMargin, contentWidth);

      // 2. Subheader
      let currentY = 126;
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(this.primaryColor)
        .text('REPORTE', leftMargin, currentY, { characterSpacing: 1 });

      currentY += 12;
      doc
        .font('Helvetica-Bold')
        .fontSize(18)
        .fillColor(this.textColor)
        .text('Ventas y Caja', leftMargin, currentY);

      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('Periodo: ', rightMargin - 220, currentY, { continued: true })
        .fillColor(this.mutedColor)
        .text(`${data.period.from} al ${data.period.to}`)
        .fillColor(this.textColor)
        .text('Generado: ', rightMargin - 220, currentY + 12, { continued: true })
        .fillColor(this.mutedColor)
        .text(data.period.generatedAt);

      currentY += 32;

      // 3. Section: RESUMEN DEL PERIODO
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('RESUMEN DEL PERIODO', leftMargin, currentY);

      currentY += 14;

      const cardWidth = (contentWidth - 24) / 4;
      const cardHeight = 54;

      const kpis = [
        {
          title: 'TOTAL PEDIDOS',
          val: `${data.summary.totalSales}`,
          sub: 'en el periodo',
        },
        {
          title: 'FINALIZADAS',
          val: `${data.summary.finalizedCount}`,
          sub: `${data.summary.finalizedPercent} del total`,
        },
        {
          title: 'CANCELADAS',
          val: `${data.summary.cancelledCount}`,
          sub: `${data.summary.cancelledPercent} del total`,
        },
        {
          title: 'INGRESOS',
          val: `S/ ${data.summary.totalRevenue.toFixed(2)}`,
          sub: `ticket prom. S/ ${data.summary.averageTicket.toFixed(2)}`,
        },
      ];

      kpis.forEach((kpi, idx) => {
        const x = leftMargin + idx * (cardWidth + 8);
        this.drawKpiCard(doc, x, currentY, cardWidth, cardHeight, kpi);
      });

      currentY += cardHeight + 18;

      // 4. Section: VENTAS POR MÉTODO DE PAGO
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('VENTAS POR MÉTODO DE PAGO / ESTADO', leftMargin, currentY);

      currentY += 12;

      const methodCols = [
        { label: 'MÉTODO / ESTADO', width: contentWidth * 0.5, align: 'left' },
        { label: 'CANT.', width: contentWidth * 0.25, align: 'center' },
        { label: 'MONTO', width: contentWidth * 0.25, align: 'right' },
      ];

      currentY = this.drawTableHeader(doc, methodCols, leftMargin, currentY);

      if (data.salesByMethodOrStatus.length === 0) {
        currentY = this.drawEmptyRow(doc, 'Sin movimientos en el periodo', leftMargin, currentY, contentWidth);
      } else {
        data.salesByMethodOrStatus.forEach((m, idx) => {
          const isEven = idx % 2 === 0;
          currentY = this.drawTableRow(
            doc,
            [
              { text: m.name, width: contentWidth * 0.5, align: 'left' },
              { text: `${m.count}`, width: contentWidth * 0.25, align: 'center' },
              { text: `S/ ${m.total.toFixed(2)}`, width: contentWidth * 0.25, align: 'right' },
            ],
            leftMargin,
            currentY,
            contentWidth,
            isEven
          );
        });
      }

      currentY += 18;

      // 5. Section: VENTAS POR MOZO
      if (currentY > 640) {
        doc.addPage();
        currentY = 35;
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('VENTAS POR MOZO', leftMargin, currentY);

      currentY += 12;

      const waiterCols = [
        { label: 'MOZO', width: contentWidth * 0.4, align: 'left' },
        { label: 'PEDIDOS', width: contentWidth * 0.2, align: 'center' },
        { label: 'FINALIZADAS', width: contentWidth * 0.2, align: 'center' },
        { label: 'INGRESOS', width: contentWidth * 0.2, align: 'right' },
      ];

      currentY = this.drawTableHeader(doc, waiterCols, leftMargin, currentY);

      if (data.salesByWaiter.length === 0) {
        currentY = this.drawEmptyRow(doc, 'Sin actividad de mozos', leftMargin, currentY, contentWidth);
      } else {
        data.salesByWaiter.forEach((w, idx) => {
          const isEven = idx % 2 === 0;
          currentY = this.drawTableRow(
            doc,
            [
              { text: w.waiterName, width: contentWidth * 0.4, align: 'left' },
              { text: `${w.ordersCount}`, width: contentWidth * 0.2, align: 'center' },
              { text: `${w.finalizedCount}`, width: contentWidth * 0.2, align: 'center' },
              { text: `S/ ${w.totalRevenue.toFixed(2)}`, width: contentWidth * 0.2, align: 'right' },
            ],
            leftMargin,
            currentY,
            contentWidth,
            isEven
          );
        });
      }

      currentY += 18;

      // 6. Section: DETALLE DE VENTAS
      if (currentY > 660) {
        doc.addPage();
        currentY = 35;
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(this.textColor)
        .text('DETALLE', leftMargin, currentY);

      currentY += 12;

      const salesDetailCols = [
        { label: 'ID', width: contentWidth * 0.08, align: 'center' },
        { label: 'FECHA', width: contentWidth * 0.16, align: 'center' },
        { label: 'CLIENTE', width: contentWidth * 0.26, align: 'left' },
        { label: 'MOZO / MESA', width: contentWidth * 0.22, align: 'left' },
        { label: 'ESTADO', width: contentWidth * 0.14, align: 'center' },
        { label: 'TOTAL', width: contentWidth * 0.14, align: 'right' },
      ];

      currentY = this.drawTableHeader(doc, salesDetailCols, leftMargin, currentY);

      if (data.details.length === 0) {
        currentY = this.drawEmptyRow(doc, 'Sin comandas registradas en el periodo', leftMargin, currentY, contentWidth);
      } else {
        data.details.forEach((item, idx) => {
          if (currentY > 740) {
            doc.addPage();
            currentY = 35;
            currentY = this.drawTableHeader(doc, salesDetailCols, leftMargin, currentY);
          }
          const isEven = idx % 2 === 0;
          currentY = this.drawTableRow(
            doc,
            [
              { text: `#${item.id}`, width: contentWidth * 0.08, align: 'center' },
              { text: item.date, width: contentWidth * 0.16, align: 'center' },
              { text: item.customerName, width: contentWidth * 0.26, align: 'left' },
              { text: item.waiterOrTable, width: contentWidth * 0.22, align: 'left' },
              { text: item.status, width: contentWidth * 0.14, align: 'center' },
              { text: `S/ ${item.total.toFixed(2)}`, width: contentWidth * 0.14, align: 'right' },
            ],
            leftMargin,
            currentY,
            contentWidth,
            isEven
          );
        });
      }

      // Summary note below detail
      currentY += 14;
      if (currentY > 750) {
        doc.addPage();
        currentY = 35;
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(this.textColor)
        .text(`TOTAL INGRESOS S/ ${data.summary.totalRevenue.toFixed(2)}`, leftMargin, currentY);

      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(this.mutedColor)
        .text(
          `Se listan ${data.details.length} ventas. El total de ingresos corresponde solo a las ventas finalizadas.`,
          leftMargin,
          currentY + 12
        );

      this.applyFootersAndPageNumbers(doc, data.business.name);

      doc.end();
    });
  }

  // --- Helper Methods ---

  private drawHeaderBanner(
    doc: any,
    business: { name: string; subtitle: string; ruc: string; address: string; phone: string },
    left: number,
    width: number
  ) {
    const bannerHeight = 84;
    const y = 28;

    // Dark charcoal background
    doc.rect(left, y, width, bannerHeight).fill(this.darkBgColor);

    // Left block: Brand name & subtitle
    doc
      .font('Helvetica-Bold')
      .fontSize(22)
      .fillColor(this.primaryColor)
      .text(business.name.toUpperCase(), left + 18, y + 20);

    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor('#FFFFFF')
      .text(business.subtitle.toUpperCase(), left + 18, y + 48, { characterSpacing: 1.5 });

    // Right block: Business legal details
    const rightBlockX = left + width - 210;
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#BDBDBD')
      .text(`R.U.C. ${business.ruc}`, rightBlockX, y + 20, { align: 'right', width: 195 })
      .text(business.address, rightBlockX, y + 33, { align: 'right', width: 195 })
      .text(business.phone, rightBlockX, y + 46, { align: 'right', width: 195 });

    // Solid accent line below header banner
    doc.rect(left, y + bannerHeight, width, 5).fill(this.primaryColor);
  }

  private drawKpiCard(
    doc: any,
    x: number,
    y: number,
    w: number,
    h: number,
    kpi: { title: string; val: string; sub: string }
  ) {
    doc.roundedRect(x, y, w, h, 4).fillAndStroke(this.cardBgColor, this.cardBorderColor);

    doc
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .fillColor(this.mutedColor)
      .text(kpi.title, x + 8, y + 8, { width: w - 16, ellipsis: true });

    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(this.textColor)
      .text(kpi.val, x + 8, y + 20, { width: w - 16, ellipsis: true });

    doc
      .font('Helvetica')
      .fontSize(6.8)
      .fillColor(this.mutedColor)
      .text(kpi.sub, x + 8, y + 38, { width: w - 16, ellipsis: true });
  }

  private drawTableHeader(
    doc: any,
    cols: { label: string; width: number; align: string }[],
    left: number,
    y: number
  ): number {
    const headerHeight = 20;
    let currentX = left;

    // Header background
    const totalWidth = cols.reduce((sum, c) => sum + c.width, 0);
    doc.rect(left, y, totalWidth, headerHeight).fill(this.darkBgColor);

    cols.forEach((col) => {
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(this.primaryColor)
        .text(col.label, currentX + 6, y + 6, {
          width: col.width - 12,
          align: col.align,
        });
      currentX += col.width;
    });

    return y + headerHeight;
  }

  private drawTableRow(
    doc: any,
    cells: { text: string; width: number; align: string }[],
    left: number,
    y: number,
    totalWidth: number,
    isEven: boolean
  ): number {
    const rowHeight = 18;

    if (isEven) {
      doc.rect(left, y, totalWidth, rowHeight).fill('#FBFBFA');
    }

    doc
      .rect(left, y + rowHeight - 0.5, totalWidth, 0.5)
      .fill('#EFEFEF');

    let currentX = left;
    cells.forEach((cell) => {
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(this.textColor)
        .text(cell.text || '-', currentX + 6, y + 5, {
          width: cell.width - 12,
          align: cell.align,
          ellipsis: true,
        });
      currentX += cell.width;
    });

    return y + rowHeight;
  }

  private drawEmptyRow(
    doc: any,
    message: string,
    left: number,
    y: number,
    totalWidth: number
  ): number {
    const rowHeight = 22;
    doc
      .font('Helvetica-Oblique')
      .fontSize(7.5)
      .fillColor(this.mutedColor)
      .text(message, left + 10, y + 7, { width: totalWidth - 20, align: 'center' });

    doc.rect(left, y + rowHeight - 0.5, totalWidth, 0.5).fill('#EFEFEF');
    return y + rowHeight;
  }

  private applyFootersAndPageNumbers(doc: any, businessName: string) {
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      const pageBottom = doc.page.height - 25;
      const leftMargin = 28;
      const rightMargin = doc.page.width - 28;

      // Divider line
      doc
        .rect(leftMargin, pageBottom - 8, rightMargin - leftMargin, 0.5)
        .fill('#E4E4E7');

      doc
        .font('Helvetica-Bold')
        .fontSize(7)
        .fillColor(this.primaryColor)
        .text(businessName.toUpperCase(), leftMargin, pageBottom);

      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor(this.mutedColor)
        .text(`Página ${i + 1} de ${pages.count}`, rightMargin - 100, pageBottom, {
          align: 'right',
          width: 100,
        });
    }
  }
}
