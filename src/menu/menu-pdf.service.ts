import { Injectable } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import PDFDocument = require('pdfkit');

interface ProductItem {
  id: number;
  name: string;
  price: number;
  category?: string;
  isDailySpecial?: boolean;
  isDailyExtra?: boolean;
  dailyShift?: string;
  dishType?: string | null;
  isSoldOut?: boolean;
  isCombo?: boolean;
  comboDescription?: string;
  comboItems?: {
    id: number;
    productName: string;
    quantity: number;
  }[];
}

interface MenuData {
  dailyMenuPrice?: number;
  dailySpecials: ProductItem[];
  entries?: ProductItem[];
  mainDishes?: ProductItem[];
  dailyExtras?: ProductItem[];
  combos?: ProductItem[];
  categorizedMenu: {
    category: string;
    items: ProductItem[];
  }[];
}

@Injectable()
export class MenuPdfService {
  private getBgImagePath(): string | null {
    const candidates = [
      path.join(process.cwd(), 'assets', 'images', 'background-carta.jpg'),
      path.join(
        process.cwd(),
        'dist',
        'assets',
        'images',
        'background-carta.jpg',
      ),
      path.join(
        __dirname,
        '..',
        '..',
        'assets',
        'images',
        'background-carta.jpg',
      ),
      path.join(
        process.cwd(),
        '..',
        'foodcore-f',
        'public',
        'images',
        'carta',
        'background-carta.jpg',
      ),
    ];

    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  async generateMenuPdf(
    data: MenuData,
    restaurantName = 'Restaurante Anticuchería Matías',
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        autoFirstPage: true,
        bufferPages: true,
      });

      const buffers: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', (err: Error) => reject(err));

      const pageWidth = doc.page.width; // ~595.28
      const pageHeight = doc.page.height; // ~841.89
      const margin = 36;
      const contentWidth = pageWidth - margin * 2;

      const drawBackground = () => {
        // Draw background image if available
        const bgPath = this.getBgImagePath();
        if (bgPath) {
          doc.save();
          doc.image(bgPath, 0, 0, {
            width: pageWidth,
            height: pageHeight,
          });
          // Contrast dark overlay
          doc
            .rect(0, 0, pageWidth, pageHeight)
            .fillOpacity(0.78)
            .fill('#09090b');
          doc.restore();
        } else {
          // Fallback dark gradient/fill
          doc.save();
          doc.rect(0, 0, pageWidth, pageHeight).fill('#09090b');
          doc.restore();
        }

        // Decorative border
        doc.save();
        doc
          .lineWidth(1.5)
          .strokeColor('#d97706') // Amber-600
          .rect(
            margin - 10,
            margin - 10,
            contentWidth + 20,
            pageHeight - margin * 2 + 20,
          )
          .stroke();
        doc.restore();
      };

      // Draw background on first page
      drawBackground();

      // Track cursor Y
      let y = margin + 12;

      // Helper to check page break
      const ensureSpace = (neededHeight: number) => {
        if (y + neededHeight > pageHeight - margin - 40) {
          doc.addPage({
            size: 'A4',
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
          });
          drawBackground();
          doc.fillOpacity(1);
          doc.strokeOpacity(1);
          y = margin + 24;
        }
      };

      // Header Branding
      doc.save();
      // Badge pill
      const badgeText = 'CARTA DIGITAL';
      doc.fontSize(12).font('Helvetica-Bold');
      const badgeWidth = doc.widthOfString(badgeText) + 20;
      const badgeX = (pageWidth - badgeWidth) / 2;
      doc
        .roundedRect(badgeX, y, badgeWidth, 20, 10)
        .fillOpacity(0.2)
        .fill('#f59e0b');
      doc
        .fillOpacity(1)
        .fillColor('#fbbf24')
        .text(badgeText, badgeX, y + 4, { width: badgeWidth, align: 'center' });
      y += 28;

      // Restaurant Name
      doc
        .fontSize(26)
        .font('Helvetica-Bold')
        .fillColor('#ffffff')
        .text(restaurantName.toUpperCase(), margin, y, {
          width: contentWidth,
          align: 'center',
        });
      y += 30;

      // Subtitle / Divider
      doc
        .fontSize(13)
        .font('Helvetica')
        .fillColor('#a1a1aa')
        .text('Carta Oficial & Platos del Día', margin, y, {
          width: contentWidth,
          align: 'center',
        });
      y += 20;

      // Amber separator line
      doc
        .lineWidth(1)
        .strokeColor('#f59e0b')
        .moveTo(margin + 40, y)
        .lineTo(pageWidth - margin - 40, y)
        .stroke();
      y += 20;
      doc.restore();

      // Helper to render a category section
      const renderCategorySection = (cat: {
        category: string;
        items: ProductItem[];
      }) => {
        if (!cat.items || cat.items.length === 0) return;

        ensureSpace(52);

        // Category Header Bar
        doc.save();
        doc
          .fontSize(14)
          .font('Helvetica-Bold')
          .fillColor('#f59e0b')
          .text(cat.category.toUpperCase(), margin, y);

        // Category underline
        const textW = doc.widthOfString(cat.category.toUpperCase());
        doc
          .lineWidth(0.8)
          .strokeColor('#71717a')
          .moveTo(margin + textW + 10, y + 9)
          .lineTo(pageWidth - margin, y + 9)
          .stroke();
        y += 22;
        doc.restore();

        // Render Category Items in 2 Columns
        const colWidth = (contentWidth - 14) / 2;
        for (let i = 0; i < cat.items.length; i += 2) {
          ensureSpace(28);

          const item1 = cat.items[i];
          const item2 = cat.items[i + 1];

          this.renderProductRow(doc, item1, margin, y, colWidth);
          if (item2) {
            this.renderProductRow(
              doc,
              item2,
              margin + colWidth + 14,
              y,
              colWidth,
            );
          }

          y += 26;
        }

        y += 10;
      };

      // 1. SECTION: COMBOS
      const combos = data.combos || [];
      if (combos.length > 0) {
        ensureSpace(70);

        // Section Title: COMBOS (Fondo dorado especial)
        doc.save();
        doc
          .roundedRect(margin, y, contentWidth, 28, 6)
          .fillOpacity(0.25)
          .fill('#d97706');
        doc
          .fillOpacity(1)
          .fillColor('#fbbf24')
          .fontSize(15)
          .font('Helvetica-Bold')
          .text('COMBOS', margin + 10, y + 6, { width: contentWidth - 20 });
        y += 34;
        doc.restore();

        // 2 Columns: Left (Combo + Price) | Right (Contenido / Descripción)
        const leftColWidth = 205;
        const rightColWidth = contentWidth - leftColWidth - 14;
        const leftColX = margin;
        const rightColX = margin + leftColWidth + 14;

        // Subheaders for Combos
        ensureSpace(24);
        doc.save();
        doc
          .fontSize(13)
          .font('Helvetica-Bold')
          .fillColor('#f59e0b')
          .text('COMBO / PRECIO', leftColX, y)
          .text('CONTENIDO DEL COMBO', rightColX, y);
        y += 20;
        doc.restore();

        for (const combo of combos) {
          ensureSpace(30);

          doc.save();

          // Left Column: Combo Name & Price
          const comboTitle = combo.name.toUpperCase();
          const priceStr = combo.isSoldOut
            ? 'AGOTADO'
            : `S/ ${(Number(combo.price) || 0).toFixed(2)}`;

          doc
            .fontSize(12.5)
            .font('Helvetica-Bold')
            .fillColor(combo.isSoldOut ? '#71717a' : '#ffffff')
            .text(comboTitle, leftColX, y + 2, {
              width: leftColWidth - 80,
              ellipsis: true,
              lineBreak: false,
            });

          doc
            .fontSize(12.5)
            .font('Helvetica-Bold')
            .fillColor(combo.isSoldOut ? '#ef4444' : '#fbbf24')
            .text(priceStr, leftColX + leftColWidth - 78, y + 2, {
              width: 78,
              align: 'right',
            });

          // Right Column: Content description
          const desc = combo.comboDescription || combo.name;
          doc
            .fontSize(12)
            .font('Helvetica')
            .fillColor(combo.isSoldOut ? '#71717a' : '#d4d4d8')
            .text(desc, rightColX, y + 2, {
              width: rightColWidth,
              ellipsis: true,
            });

          doc.restore();

          y += 26;
        }

        y += 14;
      }

      // 2. SECTION: CHICHARRONES (Categoría con rango 2)
      const chicharronesCategories = (data.categorizedMenu || []).filter((c) =>
        (c.category || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .includes('chicharron'),
      );
      for (const cat of chicharronesCategories) {
        renderCategorySection(cat);
      }

      // 3. SECTION: MENÚ DEL DÍA (Entradas y Platos de Fondo con Precio General y Extras)
      const menuPrice = data.dailyMenuPrice || 15.0;
      const entries =
        data.entries ||
        data.dailySpecials?.filter((p) => p.dishType === 'ENTRADA') ||
        [];
      const mainDishes =
        data.mainDishes ||
        data.dailySpecials?.filter(
          (p) =>
            !p.isDailyExtra &&
            (p.dishType === 'FONDO' || (!p.dishType && p.isDailySpecial)),
        ) ||
        [];
      const dailyExtras =
        data.dailyExtras ||
        data.dailySpecials?.filter((p) => p.isDailyExtra) ||
        [];
      const hasMenuSpecials =
        entries.length > 0 ||
        mainDishes.length > 0 ||
        dailyExtras.length > 0 ||
        (data.dailySpecials && data.dailySpecials.length > 0);

      if (hasMenuSpecials) {
        ensureSpace(70);

        // Calculate Peru hour for shift label
        const peruHour = (new Date().getUTCHours() - 5 + 24) % 24;
        const shiftName = peruHour < 17 ? 'ALMUERZO' : 'CENA';

        // Section Title: MENÚ – ALMUERZO: S/ {price} or MENÚ – CENA: S/ {price}
        doc.save();
        doc
          .roundedRect(margin, y, contentWidth, 28, 6)
          .fillOpacity(0.25)
          .fill('#d97706');
        doc
          .fillOpacity(1)
          .fillColor('#fbbf24')
          .fontSize(15)
          .font('Helvetica-Bold')
          .text(
            `MENÚ – ${shiftName}: S/ ${menuPrice.toFixed(2)}`,
            margin + 10,
            y + 6,
            { width: contentWidth - 20 },
          );
        y += 34;
        doc.restore();

        const colWidth = (contentWidth - 14) / 2;
        const leftColX = margin;
        const rightColX = margin + colWidth + 14;

        if (entries.length > 0 || mainDishes.length > 0) {
          // Subheaders for Entradas & Platos del Día
          ensureSpace(24);
          doc.save();
          doc
            .fontSize(13)
            .font('Helvetica-Bold')
            .fillColor('#f59e0b')
            .text('ENTRADAS', leftColX, y)
            .text('PLATOS DEL DÍA', rightColX, y);
          y += 20;
          doc.restore();

          const maxRows = Math.max(entries.length, mainDishes.length);
          for (let i = 0; i < maxRows; i++) {
            ensureSpace(28);

            const entryItem = entries[i];
            const mainItem = mainDishes[i];

            if (entryItem) {
              this.renderDailyMenuItem(doc, entryItem, leftColX, y, colWidth);
            }
            if (mainItem) {
              this.renderDailyMenuItem(doc, mainItem, rightColX, y, colWidth);
            }

            y += 26;
          }

          y += 6;
        }

        // Subcategory: Extra (No incluye entrada) - Precio fijo S/ 15.00
        if (dailyExtras.length > 0) {
          ensureSpace(34);
          doc.save();
          doc
            .fontSize(13)
            .font('Helvetica-Bold')
            .fillColor('#f59e0b')
            .text('EXTRA (NO INCLUYE ENTRADA): S/ 15.00', leftColX, y);
          y += 20;
          doc.restore();

          for (let i = 0; i < dailyExtras.length; i += 2) {
            ensureSpace(28);
            const extraLeft = dailyExtras[i];
            const extraRight = dailyExtras[i + 1];

            if (extraLeft) {
              this.renderDailyMenuItem(doc, extraLeft, leftColX, y, colWidth);
            }
            if (extraRight) {
              this.renderDailyMenuItem(doc, extraRight, rightColX, y, colWidth);
            }

            y += 26;
          }

          y += 6;
        }

        y += 8;
      }

      // 4+. SECTION: CATEGORÍAS RESTANTES (Jugos, Bebidas, Desayuno, Sandwich, Complementos, etc.)
      const otherCategories = (data.categorizedMenu || []).filter(
        (c) =>
          !(c.category || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
            .includes('chicharron'),
      );
      for (const cat of otherCategories) {
        renderCategorySection(cat);
      }

      // Add Footer on all buffered pages
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);

        // Footer Bar
        const footerY = pageHeight - margin - 6;
        doc.save();
        doc
          .lineWidth(0.5)
          .strokeColor('#3f3f46')
          .moveTo(margin, footerY - 6)
          .lineTo(pageWidth - margin, footerY - 6)
          .stroke();

        doc
          .fontSize(11.5)
          .font('Helvetica')
          .fillColor('#71717a')
          .text(
            'Precios en Nuevos Soles (S/). Impuestos incluidos.',
            margin,
            footerY,
            {
              width: contentWidth,
              align: 'left',
              lineBreak: false,
            },
          );

        doc.text(`Página ${i + 1} de ${range.count}`, margin, footerY, {
          width: contentWidth,
          align: 'right',
          lineBreak: false,
        });
        doc.restore();
      }

      doc.end();
    });
  }

  private renderDailyMenuItem(
    doc: PDFKit.PDFDocument,
    item: ProductItem,
    x: number,
    y: number,
    width: number,
  ) {
    doc.save();

    // Name directly without any star symbol or glitch character
    doc
      .fontSize(12.5)
      .font('Helvetica-Bold')
      .fillColor(item.isSoldOut ? '#71717a' : '#f4f4f5')
      .text(item.name, x, y + 2, {
        width: item.isSoldOut ? width - 75 : width,
        ellipsis: true,
        lineBreak: false,
      });

    // Sold Out badge if sold out (no individual price is rendered for daily specials)
    if (item.isSoldOut) {
      doc
        .fontSize(11.5)
        .font('Helvetica-Bold')
        .fillColor('#ef4444')
        .text('AGOTADO', x + width - 72, y + 2.5, {
          width: 70,
          align: 'right',
        });
    }

    doc.restore();
  }

  private renderProductRow(
    doc: PDFKit.PDFDocument,
    item: ProductItem,
    x: number,
    y: number,
    width: number,
  ) {
    doc.save();
    // Name
    doc
      .fontSize(12.5)
      .font('Helvetica')
      .fillColor(item.isSoldOut ? '#71717a' : '#e4e4e7')
      .text(item.name, x, y + 2, {
        width: width - 80,
        ellipsis: true,
        lineBreak: false,
      });

    // Price
    const priceText = item.isSoldOut
      ? 'AGOTADO'
      : `S/ ${(Number(item.price) || 0).toFixed(2)}`;
    doc
      .fontSize(12.5)
      .font('Helvetica-Bold')
      .fillColor(item.isSoldOut ? '#ef4444' : '#fbbf24')
      .text(priceText, x + width - 78, y + 2, {
        width: 78,
        align: 'right',
      });

    doc.restore();
  }
}
