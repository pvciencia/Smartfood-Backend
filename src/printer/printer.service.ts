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
        this.prisma.storeSetting.findUnique({ where: { key: 'PRINTER_WIDTH' } }),
      ]);

      const ip =
        ipSetting?.value ||
        process.env.PRINTER_IP ||
        '192.168.100.100';
      const port = portSetting
        ? parseInt(portSetting.value, 10)
        : parseInt(process.env.PRINTER_PORT || '9100', 10);
      const paperWidth = widthSetting
        ? parseInt(widthSetting.value, 10)
        : parseInt(process.env.PRINTER_WIDTH || '80', 10);

      return { ip, port, paperWidth };
    } catch (error) {
      this.logger.warn(`Error reading printer config from DB: ${error.message}`);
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

    return {
      success: true,
      message: 'Configuración de impresora actualizada correctamente',
      config: { ip: ip.trim(), port, paperWidth },
    };
  }

  /**
   * Sends raw binary buffer over TCP socket to network thermal printer
   */
  async sendRaw(
    buffer: Buffer,
    overrideIp?: string,
    overridePort?: number,
  ): Promise<{ success: boolean; message: string }> {
    const config = await this.getConfig();
    const host = overrideIp || config.ip;
    const port = overridePort || config.port;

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
        this.logger.log(`Conectado a la impresora en ${host}:${port}. Enviando ${buffer.length} bytes...`);
        socket.write(buffer, (err) => {
          if (err) {
            this.logger.error(`Error enviando datos a la impresora: ${err.message}`);
            finish(false, `Error enviando datos a la impresora: ${err.message}`);
          } else {
            // Small delay to ensure data is flushed over socket
            setTimeout(() => {
              finish(true, `Impresión enviada correctamente a ${host}:${port}`);
            }, 250);
          }
        });
      });

      socket.on('timeout', () => {
        this.logger.error(`Timeout (4s) conectando a la impresora en ${host}:${port}`);
        finish(
          false,
          `No se pudo conectar a la impresora en ${host}:${port} (Tiempo de espera agotado). Verifica que la impresora esté encendida y conectada a la red.`,
        );
      });

      socket.on('error', (err: any) => {
        this.logger.error(`Error de socket en ${host}:${port}: ${err.message} (${err.code})`);
        let detail = err.message;
        if (err.code === 'ECONNREFUSED') {
          detail = `Conexión rechazada en ${host}:${port}. Verifica la IP y que el puerto 9100 esté habilitado en la impresora.`;
        } else if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
          detail = `La IP ${host} no es alcanzable desde este servidor. Verifica la conexión Ethernet/Wi-Fi del router.`;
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
    const timeStr = now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    builder
      .init()
      .align('center')
      .size(2, 2)
      .bold(true)
      .textLn('LA CHICHARRONERIA')
      .size(1, 1)
      .bold(false)
      .textLn('SISTEMA FOODCORE POS')
      .doubleSeparator()
      .bold(true)
      .size(1, 2)
      .textLn('PRUEBA DE CONEXION EXITOSA')
      .size(1, 1)
      .bold(false)
      .separator()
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
   * Prints Kitchen Order Comanda (Comanda de Cocina)
   */
  async printComanda(dto: PrintComandaDto) {
    const config = await this.getConfig();
    const builder = new EscPosBuilder(config.paperWidth);

    const comandaNum = dto.comandaNum || 1000 + dto.roundNumber;
    const sentDate = dto.sentAt ? new Date(dto.sentAt) : new Date();
    const dateStr = sentDate.toLocaleDateString('es-PE');
    const timeStr = sentDate.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

    builder
      .init()
      .align('center')
      .bold(true)
      .size(1, 2)
      .textLn('LA CHICHARRONERIA')
      .size(1, 1)
      .bold(false)
      .textLn(`Comanda de Cocina · Ronda ${dto.roundNumber}`)
      .doubleSeparator()
      .align('center')
      .bold(true)
      .size(2, 2)
      .textLn(`# ${comandaNum}`)
      .size(1, 1)
      .bold(false)
      .separator()
      .align('left')
      .row2Col('Mesa:', dto.tableLabel, true)
      .row2Col('Mozo:', dto.waiter)
      .row2Col('Hora:', timeStr)
      .row2Col('Fecha:', dateStr)
      .doubleSeparator()
      .align('center')
      .bold(true)
      .textLn('DETALLE DEL PEDIDO')
      .separator();

    // Dish items
    for (const item of dto.lines) {
      builder.align('left');
      builder.bold(true);
      builder.textLn(`${item.qty}x ${item.name.toUpperCase()}`);
      builder.bold(false);

      if (item.dishEntry || item.dishMain) {
        if (item.dishEntry) builder.textLn(`   - Entrada: ${item.dishEntry}`);
        if (item.dishMain) builder.textLn(`   - Fondo: ${item.dishMain}`);
      }

      if (item.notes) {
        builder.textLn(`   -> ${item.notes}`);
      }
      builder.textLn();
    }

    const totalPlatos = dto.lines.reduce((acc, l) => acc + l.qty, 0);

    builder
      .doubleSeparator()
      .row2Col('Total platos:', `${totalPlatos}`, true)
      .doubleSeparator()
      .align('center')
      .bold(true)
      .textLn('*** USO INTERNO - COCINA ***')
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
    const timeStr = closedDate.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    const methodStr = (dto.payment?.method || 'EFECTIVO').toUpperCase();

    builder
      .init()
      .align('center')
      .bold(true)
      .size(1, 2)
      .textLn('LA CHICHARRONERIA')
      .size(1, 1)
      .bold(false)
      .textLn('COMPROBANTE DE PAGO')
      .doubleSeparator()
      .align('left')
      .row2Col('Mesa:', dto.tableLabel, true)
      .row2Col('Atendido por:', dto.waiterName)
      .row2Col('Cajero:', dto.cashierName)
      .row2Col('Fecha / Hora:', `${dateStr} ${timeStr}`)
      .doubleSeparator()
      .align('center')
      .bold(true)
      .textLn('DETALLE DE CONSUMO')
      .separator();

    // Table Header
    builder.row3Col('CANT', 'DESCRIPCION', 'TOTAL');
    builder.separator();

    // Lines
    for (const line of dto.lines) {
      builder.row3Col(
        `${line.quantity}x`,
        line.productName,
        `S/ ${line.subtotal.toFixed(2)}`,
      );
      if (line.notes) {
        builder.textLn(`   -> ${line.notes}`);
      }
    }

    builder
      .doubleSeparator()
      .align('left')
      .size(1, 2)
      .bold(true)
      .row2Col('TOTAL PAGADO:', `S/ ${dto.totalAmount.toFixed(2)}`, true)
      .size(1, 1)
      .bold(false)
      .separator()
      .row2Col('Metodo de Pago:', methodStr, true);

    if (dto.payment?.receivedAmount) {
      builder.row2Col('Recibido:', `S/ ${dto.payment.receivedAmount.toFixed(2)}`);
    }

    if (dto.payment?.changeAmount !== undefined && dto.payment?.changeAmount >= 0) {
      builder.row2Col('Vuelto:', `S/ ${dto.payment.changeAmount.toFixed(2)}`, true);
    }

    if (dto.payment?.reference) {
      builder.row2Col('Nro. Operacion:', dto.payment.reference);
    }

    if (dto.payment?.securityCode) {
      builder.row2Col('Cod. Seguridad:', dto.payment.securityCode);
    }

    builder
      .doubleSeparator()
      .align('center')
      .bold(true)
      .textLn('¡GRACIAS POR SU PREFERENCIA!')
      .feed(2)
      .cut();

    // If payment method is cash, trigger opening the cash drawer
    if (methodStr === 'EFECTIVO' || methodStr === 'CASH') {
      builder.openCashDrawer();
    }

    return this.sendRaw(builder.toBuffer());
  }
}
