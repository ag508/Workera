import { createHash } from 'crypto';
import { dirname, join } from 'path';
import { Injectable, Logger } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import { createWorker } from 'tesseract.js';

const PAGES = 3;
/** About 200 dots per inch on a normal page. */
const WIDTH = 1700;
const TIME_LIMIT_MS = 45_000;
/** Below this, the letters are mostly guesses from pictures and dirt. */
const SURE_ENOUGH = 50;
const MAX_WAITING = 20;
const REMEMBERED = 30;

/**
 * Reads the text in scanned pages, on this server, so that no resume goes to
 * an outside service. One scan at a time, because it keeps a processor busy.
 */
@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);
  private readonly data = join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
  /** Applying reads the same file twice: to fill in the form, and on sending. */
  private readonly known = new Map<string, Promise<string>>();
  private last: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  /** The text, or an empty one when there is none to be found. Never fails. */
  readPdf(pdf: Buffer): Promise<string> {
    const key = createHash('sha256').update(pdf).digest('hex');
    const before = this.known.get(key);
    if (before) return before;
    if (this.waiting >= MAX_WAITING) return Promise.resolve('');

    this.waiting++;
    const reading = this.last
      .then(() => this.recognize(pdf))
      .catch((error) => {
        this.logger.warn(`Scan not read: ${error.message}`);
        this.known.delete(key);
        return '';
      })
      .finally(() => this.waiting--);
    this.last = reading;
    this.known.set(key, reading);
    if (this.known.size > REMEMBERED) this.known.delete(this.known.keys().next().value);
    return reading;
  }

  private async recognize(pdf: Buffer): Promise<string> {
    const started = Date.now();
    const parser = new PDFParse({ data: new Uint8Array(pdf) });
    let pages: Uint8Array[];
    try {
      const shots = await parser.getScreenshot({ first: PAGES, desiredWidth: WIDTH, imageBuffer: true, imageDataUrl: false });
      pages = shots.pages.map((p) => p.data);
    } finally {
      await parser.destroy();
    }
    const worker = await createWorker('eng', 1, { langPath: this.data, cacheMethod: 'none', gzip: true });
    let timer: NodeJS.Timeout;
    const tooLong = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('it took too long')), TIME_LIMIT_MS);
    });
    try {
      const texts: string[] = [];
      for (const page of pages) {
        const { data } = await Promise.race([worker.recognize(Buffer.from(page)), tooLong]);
        if (data.confidence >= SURE_ENOUGH) texts.push(data.text);
      }
      this.logger.log(`Read a scan of ${pages.length} page(s) in ${Date.now() - started} ms`);
      return texts.join('\n');
    } finally {
      clearTimeout(timer);
      await worker.terminate();
    }
  }
}
