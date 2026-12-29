// Tries the AI key in backend/.env with a made-up person, through the same code the app uses.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { ConfigService } from '@nestjs/config';
import { AiService } from '../src/ai/ai.service';
import { EmbeddingService } from '../src/ai/embedding.service';
import { NvidiaNimService } from '../src/ai/nvidia-nim.service';

const file = join(__dirname, '../.env');
const settings = { ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env };
const config = new ConfigService(settings);
const nim = new NvidiaNimService(config);
const embedding = new EmbeddingService(config, nim);
const RESUME = `Nora Example\nnora@example.com\nLisbon\n\nBackend Engineer, Sample Bank, 2019-03 to 2024-03\nBuilt payment services with Node.js and PostgreSQL.`;

let failed = false;
async function step(name: string, run: () => Promise<string>) {
  const start = Date.now();
  try {
    const result = await run();
    console.log(`ok      ${name}: ${result} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
  } catch (error) {
    failed = true;
    const answer = error.response?.data;
    console.log(`FAILED  ${name}: ${error.message}${answer ? ` ${JSON.stringify(answer).slice(0, 300)}` : ''}`);
  }
}

async function main() {
  if (!nim.isEnabled()) throw new Error('NVIDIA_NIM_API_KEY is missing in backend/.env');
  await step('writes text', async () => (await nim.chat([{ role: 'user', content: 'Reply with the single word: ready' }])).trim().slice(0, 40));
  await step('reads a resume as data', async () => {
    const r = await nim.chatJSON<{ name: string; skills: string[] }>('Return ONLY valid JSON.', `Return {"name": string, "skills": [string]} for this resume:\n${RESUME}`);
    return `${r.name}, ${r.skills.join(', ')}`;
  });
  await step('compares a resume with a job', async () => {
    const fit = await new AiService(nim).assessFit(RESUME, 'Senior Backend Engineer. Node.js, PostgreSQL, Kubernetes. 4 years.');
    if (!fit) throw new Error('no usable answer, see the message above');
    return `${fit.matchScore} of 100, missing ${fit.gaps[0] || 'nothing'}`;
  });
  await step('searches by meaning', async () => {
    const [bank, bakery] = await embedding.embed(['Payment services for a bank', 'Bread and cakes'], 'passage');
    const [query] = await embedding.embed(['fintech background'], 'query');
    const like = (v: number[]) => v.reduce((sum, x, i) => sum + x * query[i], 0);
    if (like(bank) <= like(bakery)) throw new Error('the unrelated text came out closer');
    return `${embedding.model}, ${query.length} numbers per text`;
  });
}

main().catch((e) => { failed = true; console.log(e.message); }).finally(() => process.exit(failed ? 1 : 0));
