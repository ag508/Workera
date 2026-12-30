// Asks for the PostgreSQL password, creates the database if it is missing, and
// saves the password in backend/.env. Never changes or deletes an existing database.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import pg from 'pg';

const file = fileURLToPath(new URL('../.env', import.meta.url));
if (!existsSync(file)) copyFileSync(fileURLToPath(new URL('../.env.example', import.meta.url)), file);
const env = parseEnv(readFileSync(file, 'utf8'));
const host = env.DB_HOST || 'localhost';
const port = Number(env.DB_PORT || 5432);
const user = env.DB_USERNAME || 'postgres';
const database = env.DB_NAME || 'workera';

function askPassword() {
  process.stdout.write(`PostgreSQL password for "${user}" (typing stays hidden): `);
  const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
  const input = createInterface({ input: process.stdin, output: hidden, terminal: process.stdin.isTTY });
  return new Promise((resolve) => {
    let answer = '';
    input.on('SIGINT', () => process.exit(130));
    input.once('line', (line) => { answer = line; input.close(); });
    input.once('close', () => { process.stdout.write('\n'); resolve(answer); });
  });
}

const password = await askPassword();
const quote = ["'", '"', '`'].find((q) => !password.includes(q));
if (!password || !quote) {
  console.error(password ? 'This password mixes all kinds of quotes; please set DB_PASSWORD in backend/.env by hand.' : 'No password entered. Nothing was changed.');
  process.exit(1);
}

const client = new pg.Client({ host, port, user, password, database: 'postgres', ssl: env.DB_SSL === 'true' });
try {
  await client.connect();
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
  if (!rowCount) await client.query(`CREATE DATABASE ${client.escapeIdentifier(database)}`);
  console.log(rowCount ? `Database "${database}" already exists; left as it is.` : `Database "${database}" created.`);
} catch (error) {
  console.error(error.code === '28P01' ? `PostgreSQL did not accept this password for "${user}". Nothing was changed.` : `Could not set up the database at ${host}:${port}: ${error.message || error.code}`);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}

const line = `DB_PASSWORD=${quote}${password}${quote}`;
const text = readFileSync(file, 'utf8');
writeFileSync(file, /^DB_PASSWORD=.*$/m.test(text) ? text.replace(/^DB_PASSWORD=.*$/m, () => line) : `${text.trimEnd()}\n${line}\n`);
console.log('Password saved in backend/.env. Start the backend with: npm run dev:backend');
