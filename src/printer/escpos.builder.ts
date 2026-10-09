/**
 * Pure TypeScript ESC/POS Binary Command Builder
 * Generates raw byte buffers for thermal network/USB receipt printers without external C++ bindings.
 */
export class EscPosBuilder {
  private buffer: number[] = [];
  private cols: number = 42; // Standard 80mm printer (42 chars), 58mm is 32

  constructor(paperWidth: number = 80) {
    this.cols = paperWidth === 58 ? 32 : 42;
    this.init();
  }

  /**
   * Reset printer settings to default
   */
  init(): this {
    // ESC @ (Initialize printer)
    this.buffer.push(0x1b, 0x40);
    return this;
  }

  /**
   * Set text alignment (left, center, right)
   */
  align(alignment: 'left' | 'center' | 'right'): this {
    const map = { left: 0, center: 1, right: 2 };
    this.buffer.push(0x1b, 0x61, map[alignment] ?? 0);
    return this;
  }

  /**
   * Toggle bold mode
   */
  bold(enable: boolean = true): this {
    this.buffer.push(0x1b, 0x45, enable ? 1 : 0);
    return this;
  }

  /**
   * Set text size multiplier (1 to 8)
   */
  size(widthMultiplier: number = 1, heightMultiplier: number = 1): this {
    const w = Math.min(Math.max(widthMultiplier - 1, 0), 7);
    const h = Math.min(Math.max(heightMultiplier - 1, 0), 7);
    const n = (w << 4) | h;
    this.buffer.push(0x1d, 0x21, n);
    return this;
  }

  /**
   * Toggle underline mode
   */
  underline(enable: boolean = true): this {
    this.buffer.push(0x1b, 0x2d, enable ? 1 : 0);
    return this;
  }

  /**
   * Toggle inverted colors (white on black)
   */
  invert(enable: boolean = true): this {
    this.buffer.push(0x1d, 0x42, enable ? 1 : 0);
    return this;
  }

  /**
   * Appends text to buffer with character mapping for thermal receipt printers
   */
  text(str: string): this {
    const sanitized = this.sanitizeText(str);
    for (let i = 0; i < sanitized.length; i++) {
      this.buffer.push(sanitized.charCodeAt(i));
    }
    return this;
  }

  /**
   * Appends text followed by newline
   */
  textLn(str: string = ''): this {
    this.text(str);
    this.buffer.push(0x0a);
    return this;
  }

  /**
   * Appends centered text
   */
  textCenter(str: string): this {
    this.align('center');
    this.textLn(str);
    this.align('left');
    return this;
  }

  /**
   * Generates a horizontal separator line
   */
  separator(char: string = '-'): this {
    this.align('left');
    this.textLn(char.repeat(this.cols));
    return this;
  }

  /**
   * Generates a double line separator
   */
  doubleSeparator(): this {
    return this.separator('=');
  }

  /**
   * Print 2-column row aligned (Left text ... Right text)
   * Example: "Chicharrón Personal"              "S/ 25.00"
   */
  row2Col(left: string, right: string, boldRight: boolean = false): this {
    const rLen = right.length;
    const lMax = this.cols - rLen - 1;
    const lTrim = left.length > lMax ? left.substring(0, lMax) : left;
    const spaces = ' '.repeat(Math.max(1, this.cols - lTrim.length - rLen));

    this.align('left');
    this.text(lTrim);
    this.text(spaces);
    if (boldRight) this.bold(true);
    this.textLn(right);
    if (boldRight) this.bold(false);
    return this;
  }

  /**
   * Print 3-column table row (Qty, Description, Subtotal/Price)
   * Example: " 2x  " "Chicharron Personal        " "S/ 50.00"
   */
  row3Col(col1: string, col2: string, col3: string): this {
    const col1Width = 5; // e.g. " 2x  "
    const col3Width = 10; // e.g. " S/ 50.00 "
    const col2Width = this.cols - col1Width - col3Width;

    const c1 = col1.padEnd(col1Width).substring(0, col1Width);
    const c3 = col3.padStart(col3Width).substring(0, col3Width);

    // If description is longer than col2Width, wrap it
    if (col2.length > col2Width) {
      const firstLine = col2.substring(0, col2Width);
      const remainder = col2.substring(col2Width);
      this.textLn(`${c1}${firstLine}${c3}`);
      this.textLn(
        `${' '.repeat(col1Width)}${remainder.substring(0, col2Width)}`,
      );
    } else {
      const c2 = col2.padEnd(col2Width);
      this.textLn(`${c1}${c2}${c3}`);
    }
    return this;
  }

  /**
   * Feed empty lines
   */
  feed(lines: number = 3): this {
    for (let i = 0; i < lines; i++) {
      this.buffer.push(0x0a);
    }
    return this;
  }

  /**
   * Feed and cut paper
   */
  cut(partial: boolean = false): this {
    this.feed(3);
    // GS V 66 0 (Feed and Cut)
    this.buffer.push(0x1d, 0x56, partial ? 0x01 : 0x00);
    return this;
  }

  /**
   * Open cash drawer command (RJ11 connected to printer)
   */
  openCashDrawer(): this {
    // ESC p 0 25 250
    this.buffer.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
    return this;
  }

  /**
   * Get built binary Buffer ready to send via TCP Socket
   */
  toBuffer(): Buffer {
    return Buffer.from(this.buffer);
  }

  /**
   * Replaces special characters or accents for maximum thermal printer compatibility
   */
  private sanitizeText(str: string): string {
    if (!str) return '';
    return str
      .replace(/á/g, 'a')
      .replace(/é/g, 'e')
      .replace(/í/g, 'i')
      .replace(/ó/g, 'o')
      .replace(/ú/g, 'u')
      .replace(/Á/g, 'A')
      .replace(/É/g, 'E')
      .replace(/Í/g, 'I')
      .replace(/Ó/g, 'O')
      .replace(/Ú/g, 'U')
      .replace(/ñ/g, 'n')
      .replace(/Ñ/g, 'N')
      .replace(/•/g, '-')
      .replace(/↳/g, '->');
  }
}
