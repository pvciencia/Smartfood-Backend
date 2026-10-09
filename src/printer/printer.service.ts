import { Injectable, Logger } from '@nestjs/common';
import * as net from 'net';
import { PrismaService } from '../prisma/prisma.service';
import { EscPosBuilder } from './escpos.builder';
import {
  PrintComandaDto,
  PrintTicketDto,
  UpdatePrinterConfigDto,
} from './dto/printer.dto';

@Injectable()
export class PrinterService {
  private readonly logger = new Logger(PrinterService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves active printer configuration from database or env fallbacks
   */
  async getConfig(): Promise<{ ip: string; port: number; paperWidth: number }> {
    try {
      const [ipSetting, portSetting, widthSetting] = await Promise.all([
        this.prisma.storeSetting.findUnique({ where: { key: 'PRINTER_IP' } }),
        this.prisma.storeSetting.findUnique({ where: { key: 'PRINTER_PORT' } }),
        this.prisma.storeSetting.findUnique({
          where: { key: 'PRINTER_WIDTH' },
        }),
      ]);

      const ip =
        ipSetting?.value || process.env.PRINTER_IP || '192.168.100.100';
      const port = portSetting
        ? parseInt(portSetting.value, 10)
        : parseInt(process.env.PRINTER_PORT || '9100', 10);
      const paperWidth = widthSetting
        ? parseInt(widthSetting.value, 10)
        : parseInt(process.env.PRINTER_WIDTH || '80', 10);

      return { ip, port, paperWidth };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Error reading printer config from DB: ${errorMsg}`);
      return {
        ip: process.env.PRINTER_IP || '192.168.100.100',
        port: parseInt(process.env.PRINTER_PORT || '9100', 10),
        paperWidth: parseInt(process.env.PRINTER_WIDTH || '80', 10),
      };
    }
  }

  /**
   * Updates printer configuration in database
   */
  async updateConfig(dto: UpdatePrinterConfigDto) {
    const { ip, port, paperWidth = 80 } = dto;

    await Promise.all([
      this.prisma.storeSetting.upsert({
        where: { key: 'PRINTER_IP' },
        update: { value: ip.trim() },
        create: { key: 'PRINTER_IP', value: ip.trim() },
      }),
      this.prisma.storeSetting.upsert({
        where: { key: 'PRINTER_PORT' },
        update: { value: port.toString() },
        create: { key: 'PRINTER_PORT', value: port.toString() },
      }),
      this.prisma.storeSetting.upsert({
        where: { key: 'PRINTER_WIDTH' },
        update: { value: paperWidth.toString() },
        create: { key: 'PRINTER_WIDTH', value: paperWidth.toString() },
      }),
    ]);

    this.logger.log(
      `Printer configuration updated to ${ip}:${port} (${paperWidth}mm)`,
    );
    return {
      success: true,
      message: 'Configuracion de impresora guardada con exito',
    };
  }

  /**
   * Sends raw ESC/POS byte buffer to the physical thermal printer via TCP Socket
   */
  private async sendRaw(
    buffer: Buffer,
    customIp?: string,
    customPort?: number,
  ): Promise<{ success: boolean; message: string }> {
    const config = await this.getConfig();
    const host = customIp || config.ip;
    const port = customPort || config.port;

    return new Promise((resolve) => {
      const socket = new net.Socket();
      let resolved = false;

      const finish = (success: boolean, message: string) => {
        if (!resolved) {
          resolved = true;
          socket.destroy();
          resolve({ success, message });
        }
      };

      socket.setTimeout(4000);

      socket.connect(port, host, () => {
        this.logger.log(
          `Conectado a la impresora en ${host}:${port}. Enviando ${buffer.length} bytes...`,
        );
        socket.write(buffer, (err) => {
          if (err) {
            this.logger.error(
              `Error enviando datos a la impresora: ${err.message}`,
            );
            finish(
              false,
              `Error enviando datos a la impresora: ${err.message}`,
            );
          } else {
            setTimeout(() => {
              finish(true, `Impresion enviada correctamente a ${host}:${port}`);
            }, 250);
          }
        });
      });

      socket.on('timeout', () => {
        this.logger.error(
          `Timeout (4s) conectando a la impresora en ${host}:${port}`,
        );
        finish(
          false,
          `No se pudo conectar a la impresora en ${host}:${port} (Tiempo de espera agotado). Verifica que la impresora este encendida y conectada a la red.`,
        );
      });

      socket.on('error', (err: NodeJS.ErrnoException) => {
        const errMsg = err.message || 'Error desconocido';
        this.logger.error(
          `Error de socket en ${host}:${port}: ${errMsg} (${err.code || 'SIN_CODIGO'})`,
        );
        let detail = errMsg;
        if (err.code === 'ECONNREFUSED') {
          detail = `Conexion rechazada en ${host}:${port}. Verifica la IP y que el puerto 9100 este habilitado en la impresora.`;
        } else if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
          detail = `La IP ${host} no es alcanzable desde este servidor. Verifica la conexion Ethernet/Wi-Fi del router.`;
        }
        finish(false, detail);
      });
    });
  }

  /**
   * Prints a diagnostic test ticket
   */
  async testPrint(customIp?: string, customPort?: number) {
    const config = await this.getConfig();
    const host = customIp || config.ip;
    const port = customPort || config.port;

    const builder = new EscPosBuilder(config.paperWidth);
    const now = new Date();
    const dateStr = now.toLocaleDateString('es-PE');
    const timeStr = now.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    builder
      .init()
      .align('center')
      .size(2, 2)
      .bold(true)
      .textLn('FOODCORE POS')
      .size(1, 1)
      .bold(false)
      .textLn('PRUEBA DE CONEXION EXITOSA')
      .doubleSeparator()
      .align('left')
      .row2Col('Impresora IP:', host)
      .row2Col('Puerto TCP:', port.toString())
      .row2Col('Ancho Papel:', `${config.paperWidth} mm`)
      .row2Col('Fecha:', dateStr)
      .row2Col('Hora:', timeStr)
      .row2Col('Estado:', 'EN LINEA (OK)', true)
      .doubleSeparator()
      .align('center')
      .bold(true)
      .textLn('*** IMPRESION DIRECTA ACTIVADA ***')
      .feed(2)
      .cut();

    return this.sendRaw(builder.toBuffer(), host, port);
  }

  /**
   * Prints Kitchen Order Comanda (Diseño Corto, Directo y Letra Grande para Cocina)
   */
  async printComanda(dto: PrintComandaDto) {
    const config = await this.getConfig();
    const builder = new EscPosBuilder(config.paperWidth);

    const comandaNum = dto.comandaNum || 1000 + dto.roundNumber;
    const sentDate = dto.sentAt ? new Date(dto.sentAt) : new Date();
    const timeStr = sentDate.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    builder
      .init()
      .align('center')
      .bold(true)
      .textLn('*** COMANDA DE COCINA ***')
      .size(2, 2)
      .textLn(`MESA: ${dto.tableLabel}`)
      .size(1, 1)
      .bold(false)
      .textLn(`Ronda: #${dto.roundNumber || 1}  |  Comanda: #${comandaNum}`)
      .row2Col(`Mozo: ${dto.waiter || 'Mozo'}`, `Hora: ${timeStr}`)
      .doubleSeparator();

    // Dish items con espacio "2 X  Plato" en tamaño grande (size 1, 2)
    for (const item of dto.lines) {
      const qty = String(item.qty || 1).trim();
      const name = String(item.name || '').trim();

      builder.align('left');
      builder.bold(true);
      builder.size(1, 2);
      builder.textLn(`${qty} X  ${name}`);
      builder.size(1, 1);
      builder.bold(false);

      if (item.dishEntry || item.dishMain) {
        if (item.dishEntry) builder.textLn(`   • Entrada: ${item.dishEntry}`);
        if (item.dishMain) builder.textLn(`   • Fondo:   ${item.dishMain}`);
      }

      if (item.notes) {
        builder.textLn(`   (Nota: ${item.notes})`);
      }
    }

    builder
      .separator()
      .align('center')
      .textLn('SMARTFOOD POS - COCINA')
      .feed(2)
      .cut();

    return this.sendRaw(builder.toBuffer());
  }

  /**
   * Prints Sales Receipt / Payment Ticket (Comprobante de Pago)
   */
  async printTicket(dto: PrintTicketDto) {
    const config = await this.getConfig();
    const builder = new EscPosBuilder(config.paperWidth);

    const closedDate = dto.closedAt ? new Date(dto.closedAt) : new Date();
    const dateStr = closedDate.toLocaleDateString('es-PE');
    const timeStr = closedDate.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
    });

    builder
      .init()
      .align('center')
      .bold(true)
      .size(1, 2)
      .textLn('RESTAURANTE ANTICUCHERIA MATIAS')
      .size(1, 1)
      .bold(false)
      .textLn('NOTA DE VENTA')
      .doubleSeparator()
      .align('left')
      .row2Col('Mesa:', dto.tableLabel, true)
      .row2Col('Atendido por:', dto.waiterName)
      .row2Col('Fecha / Hora:', `${dateStr} ${timeStr}`)
      .doubleSeparator()
      .align('center')
      .bold(true)
      .textLn('DETALLE DE CONSUMO')
      .separator();

    // Table Header
    builder.bold(true).row3Col('CANT', 'DESCRIPCION', 'TOTAL').bold(false);
    builder.separator();

    // Lines con formato "2 X"
    for (const line of dto.lines) {
      builder.row3Col(
        `${line.quantity} X`,
        line.productName,
        `S/ ${line.subtotal.toFixed(2)}`,
      );
      if (line.notes) {
        builder.textLn(`   (${line.notes})`);
      }
    }

    builder
      .doubleSeparator()
      .align('left')
      .size(1, 2)
      .bold(true)
      .row2Col('TOTAL PAGADO:', `S/ ${dto.totalAmount.toFixed(2)}`, true)
      .size(1, 1)
      .bold(false);

    let hasCash = false;

    // Multiple Payments Breakdown
    if (dto.payments && dto.payments.length > 0) {
      builder.separator();
      builder.bold(true).textLn('DETALLE DE PAGO(S):').bold(false);

      dto.payments.forEach((p, idx) => {
        const pMethodUpper = (p.method || 'EFECTIVO').toUpperCase();
        if (pMethodUpper === 'EFECTIVO' || pMethodUpper === 'CASH')
          hasCash = true;

        const label =
          dto.payments!.length > 1
            ? `Pago ${idx + 1} (${pMethodUpper}):`
            : `Método (${pMethodUpper}):`;
        builder.row2Col(label, `S/ ${Number(p.amount).toFixed(2)}`, true);

        if (p.receivedAmount) {
          builder.textLn(
            `  Recibido: S/ ${Number(p.receivedAmount).toFixed(2)} | Vuelto: S/ ${Number(p.changeAmount || 0).toFixed(2)}`,
          );
        }
        if (p.reference) {
          builder.textLn(`  Ref/Op: ${p.reference}`);
        }
        if (p.securityCode) {
          builder.textLn(`  Cod. Seguridad: ${p.securityCode}`);
        }
      });
    } else if (dto.payment) {
      const methodStr = (dto.payment.method || 'EFECTIVO').toUpperCase();
      if (methodStr === 'EFECTIVO' || methodStr === 'CASH') hasCash = true;

      builder.separator();
      builder.row2Col('Metodo de Pago:', methodStr, true);

      if (dto.payment.receivedAmount) {
        builder.row2Col(
          'Recibido:',
          `S/ ${Number(dto.payment.receivedAmount).toFixed(2)}`,
        );
        builder.row2Col(
          'Vuelto:',
          `S/ ${Number(dto.payment.changeAmount || 0).toFixed(2)}`,
          true,
        );
      }

      if (dto.payment.reference) {
        builder.row2Col('Ref / Op:', dto.payment.reference);
      }

      if (dto.payment.securityCode) {
        builder.row2Col('Cod. Seguridad:', dto.payment.securityCode);
      }
    }

    builder
      .doubleSeparator()
      .align('center')
      .bold(true)
      .textLn('Restaurante Anticucheria Matias,')
      .textLn('gracias por su preferencia')
      .bold(false)
      .feed(2)
      .cut();

    if (hasCash) {
      builder.openCashDrawer();
    }

    return this.sendRaw(builder.toBuffer());
  }
}
