import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const PREFIX = 'enc:';
const key = () =>
  createHash('sha256')
    .update(`${process.env.SETTINGS_SECRET || process.env.JWT_SECRET || 'dev'}:settings`)
    .digest();

/** Encrypts a password or token before it is stored in a company's settings. */
export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export const isSealed = (stored?: string) => !!stored?.startsWith(PREFIX);

/** Empty when the server's secret changed since; the company then has to enter the value again. */
export function unseal(stored?: string): string {
  if (!isSealed(stored)) return '';
  try {
    const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
