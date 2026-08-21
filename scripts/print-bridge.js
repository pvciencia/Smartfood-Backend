/**
 * FoodCore Local Thermal Print Bridge (Agente de Impresión Local)
 * 
 * Este servidor ligero corre en la PC de Caja (o cualquier PC en el local) y conecta
 * la aplicación web de FoodCore (desplegada en Vercel o en celulares de mozos)
 * con la Impresora Térmica conectada al router (192.168.100.100:9100).
 * 
 * Requisitos: Node.js (Sin dependencias externas, usa módulos nativos de Node.js)
 */

const http = require('http');
const net = require('net');
const os = require('os');

const HTTP_PORT = process.env.BRIDGE_PORT || 3333;
const PRINTER_IP = process.env.PRINTER_IP || '192.168.100.100';
const PRINTER_PORT = process.env.PRINTER_PORT || 9100;
const PAPER_WIDTH = parseInt(process.env.PRINTER_WIDTH || '80', 10);

// --- ESC/POS Helper Functions ---
function getEscPosBuilder(width = 80) {
  const cols = width === 58 ? 32 : 42;
  const buffer = [];

  const esc = {
    init: () => { buffer.push(0x1b, 0x40); return esc; },
    align: (a) => {
      const map = { left: 0, center: 1, right: 2 };
      buffer.push(0x1b, 0x61, map[a] ?? 0);
      return esc;
    },
    bold: (enable = true) => {
      buffer.push(0x1b, 0x45, enable ? 1 : 0);
      return esc;
    },
    size: (w = 1, h = 1) => {
      const n = (Math.min(Math.max(w - 1, 0), 7) << 4) | Math.min(Math.max(h - 1, 0), 7);
      buffer.push(0x1d, 0x21, n);
      return esc;
    },
    text: (str) => {
      const clean = (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const bytes = Buffer.from(clean, 'ascii');
      for (const b of bytes) buffer.push(b);
      return esc;
    },
    feed: (lines = 1) => {
      buffer.push(0x1b, 0x64, Math.max(1, lines));
      return esc;
    },
    line: (char = '-') => {
      esc.text(char.repeat(cols));
      esc.feed(1);
      return esc;
    },
    twoCol: (left, right) => {
      const r = (right || '').toString();
      const maxLeft = cols - r.length - 1;
      const l = (left || '').toString().slice(0, Math.max(0, maxLeft));
      const spaces = Math.max(1, cols - l.length - r.length);
      esc.text(l + ' '.repeat(spaces) + r);
      esc.feed(1);
      return esc;
    },
    threeCol: (c1, c2, c3) => {
      const qty = (c1 || '').toString().padEnd(5).slice(0, 5);
      const price = (c3 || '').toString().padStart(9).slice(0, 9);
      const descLen = cols - 5 - 9;
      const desc = (c2 || '').toString().padEnd(descLen).slice(0, descLen);
      esc.text(qty + desc + price);
      esc.feed(1);
      return esc;
    },
    cut: () => {
      esc.feed(4);
      buffer.push(0x1d, 0x56, 0x41, 0x03);
      return esc;
    },
    openDrawer: () => {
      buffer.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
      return esc;
    },
    getBuffer: () => Buffer.from(buffer),
  };

  return esc.init();
}

// Build ESC/POS bytes for a Comanda (Diseño Corto y Claro con Letra Grande)
function buildComandaBuffer(data) {
  const esc = getEscPosBuilder(PAPER_WIDTH);
  const sentDate = data.sentAt ? new Date(data.sentAt) : new Date();
  const timeStr = sentDate.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: true });

  // 1. Encabezado Centrado
  esc.align('center').size(1, 1).bold(true).text('*** COMANDA DE COCINA ***').feed(1);
  esc.size(2, 2).bold(true).text(`MESA: ${data.tableLabel || '1'}`).feed(1);
  esc.size(1, 1).bold(false);
  esc.text(`Ronda: #${data.roundNumber || 1}  |  Comanda: #${data.comandaNum || 1001}`).feed(1);
  esc.twoCol(`Mozo: ${data.waiter || 'Mozo'}`, `Hora: ${timeStr}`);
  esc.line('=');

  // 2. Platos con espacio "2 X  Plato" en letra grande (size 1, 2)
  esc.align('left');
  for (const item of (data.lines || [])) {
    const qty = String(item.qty || 1).trim();
    const name = String(item.name || '').trim();

    esc.bold(true).size(1, 2).text(`${qty} X  ${name}`).feed(1);
    esc.bold(false).size(1, 1);

    if (item.dishEntry || item.dishMain) {
      if (item.dishEntry) esc.text(`   • Entrada: ${item.dishEntry}`).feed(1);
      if (item.dishMain) esc.text(`   • Fondo:   ${item.dishMain}`).feed(1);
    }
    if (item.notes) {
      esc.text(`   (Nota: ${item.notes})`).feed(1);
    }
  }

  // 3. Pie de comanda
  esc.line('-');
  esc.align('center').text('FoodCore POS - Cocina').feed(1);
  esc.cut();

  return esc.getBuffer();
}

// Build ESC/POS bytes for a Sales Receipt / Ticket (Comprobante de Pago)
function buildTicketBuffer(data) {
  const esc = getEscPosBuilder(PAPER_WIDTH);
  const closedDate = data.closedAt ? new Date(data.closedAt) : new Date();
  const dateStr = closedDate.toLocaleDateString('es-PE');
  const timeStr = closedDate.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: true });
  const methodStr = (data.payment?.method || 'EFECTIVO').toUpperCase();

  // 1. Encabezado
  esc.align('center').size(1, 2).bold(true).text('LA CHICHARRONERIA').feed(1);
  esc.size(1, 1).bold(false).text('COMPROBANTE DE PAGO').feed(1);
  esc.line('=');

  // 2. Datos de atención
  esc.align('left');
  esc.twoCol('Mesa:', data.tableLabel || 'N/A');
  esc.twoCol('Atendido por:', data.waiterName || 'Mozo');
  esc.twoCol('Cajero:', data.cashierName || 'Caja');
  esc.twoCol('Fecha / Hora:', `${dateStr} ${timeStr}`);
  esc.line('=');

  // 3. Detalle de consumo
  esc.align('center').bold(true).text('DETALLE DE CONSUMO').feed(1);
  esc.line('-');

  esc.bold(true).threeCol('CANT', 'DESCRIPCION', 'TOTAL').bold(false);
  esc.line('-');

  for (const item of (data.lines || [])) {
    const qtyStr = `${item.quantity || 1} X`;
    const priceStr = `S/ ${(item.subtotal || item.unitPrice * item.quantity || 0).toFixed(2)}`;
    esc.threeCol(qtyStr, item.productName || item.name, priceStr);
    if (item.notes) {
      esc.text(`    (${item.notes})`).feed(1);
    }
  }

  // 4. TOTAL PAGADO
  esc.line('=');
  esc.size(1, 2).bold(true);
  esc.twoCol('TOTAL PAGADO:', `S/ ${(data.totalAmount || 0).toFixed(2)}`);
  esc.size(1, 1).bold(false);

  // 5. Desglose de pago
  if (data.payment) {
    esc.line('-');
    esc.twoCol('Metodo de Pago:', methodStr);
    if (data.payment.receivedAmount) {
      esc.twoCol('Recibido:', `S/ ${Number(data.payment.receivedAmount).toFixed(2)}`);
      esc.twoCol('Vuelto:', `S/ ${Number(data.payment.changeAmount || 0).toFixed(2)}`);
    }
    if (data.payment.reference) {
      esc.twoCol('Ref / Op:', data.payment.reference);
    }
    if (data.payment.securityCode) {
      esc.twoCol('Cod. Seguridad:', data.payment.securityCode);
    }
  }

  // 6. Pie de página personalizado CodeLabs
  esc.line('=');
  esc.align('center').bold(true);
  esc.text('!GRACIAS POR SU PREFERENCIA!').feed(1);
  esc.bold(false).size(1, 1);
  esc.text('Created by CodeLabs').feed(1);
  esc.text('https://codelabs-solutions.com').feed(1);
  esc.cut();
  esc.openDrawer();

  return esc.getBuffer();
}

// Build ESC/POS bytes for a Test Ticket
function buildTestBuffer() {
  const esc = getEscPosBuilder(PAPER_WIDTH);
  esc.align('center').size(2, 2).bold(true).text('FOODCORE POS').feed(1);
  esc.size(1, 1).bold(false).text('PRUEBA DE CONEXION EXITOSA').feed(1);
  esc.line('=');
  esc.align('left');
  esc.twoCol('Estado:', 'ONLINE (OK)');
  esc.twoCol('Impresora IP:', PRINTER_IP);
  esc.twoCol('Puerto TCP:', `${PRINTER_PORT}`);
  esc.twoCol('Fecha/Hora:', new Date().toLocaleString('es-PE'));
  esc.line('-');
  esc.align('center').text('Impresion directa desde Print Bridge').feed(1);
  esc.cut();
  return esc.getBuffer();
}

// Send Raw Buffer via TCP Socket to the Thermal Printer
function sendToPrinter(rawBuffer) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let isFinished = false;

    socket.setTimeout(4000);

    socket.connect(PRINTER_PORT, PRINTER_IP, () => {
      socket.write(rawBuffer, () => {
        socket.end();
        isFinished = true;
        resolve({ success: true, message: 'Ticket enviado a la impresora térmica con éxito.' });
      });
    });

    socket.on('timeout', () => {
      socket.destroy();
      if (!isFinished) reject(new Error(`Tiempo de espera agotado conectando a ${PRINTER_IP}:${PRINTER_PORT}`));
    });

    socket.on('error', (err) => {
      socket.destroy();
      if (!isFinished) reject(new Error(`Error conectando a la impresora (${err.message})`));
    });
  });
}

// Get Local Machine IPv4 Addresses for Waiters
function getLocalIps() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

// HTTP Server
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, *');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parseBody = () => new Promise((resolve, reject) => {
    let body = [];
    req.on('data', chunk => body.push(chunk));
    req.on('end', () => {
      try {
        const text = Buffer.concat(body).toString('utf-8');
        resolve(text ? JSON.parse(text) : {});
      } catch (e) {
        reject(new Error('JSON invalido'));
      }
    });
  });

  try {
    if (req.url === '/status' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        status: 'online',
        service: 'FoodCore Print Bridge',
        printerIp: PRINTER_IP,
        printerPort: PRINTER_PORT,
        paperWidth: PAPER_WIDTH,
      }));
      return;
    }

    if (req.url === '/print/test' && req.method === 'POST') {
      const buffer = buildTestBuffer();
      const result = await sendToPrinter(buffer);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
      return;
    }

    if (req.url === '/print/comanda' && req.method === 'POST') {
      const data = await parseBody();
      const buffer = buildComandaBuffer(data);
      const result = await sendToPrinter(buffer);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
      return;
    }

    if (req.url === '/print/ticket' && req.method === 'POST') {
      const data = await parseBody();
      const buffer = buildTicketBuffer(data);
      const result = await sendToPrinter(buffer);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Ruta no encontrada' }));
  } catch (error) {
    console.error('Error procesando impresión:', error.message);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: false, message: error.message }));
  }
});

server.listen(HTTP_PORT, () => {
  const localIps = getLocalIps();
  console.log('\n======================================================');
  console.log('   🖨️  FOODCORE LOCAL PRINT BRIDGE ACTIVO  🖨️');
  console.log('======================================================');
  console.log(`📡 Conectado a Impresora Térmica en: ${PRINTER_IP}:${PRINTER_PORT}`);
  console.log(`💻 En esta misma PC de Caja usa:      http://localhost:${HTTP_PORT}`);
  if (localIps.length > 0) {
    console.log(`📱 En los CELULARES de los Mozos usa: http://${localIps[0]}:${HTTP_PORT}`);
  }
  console.log('======================================================\n');
});
