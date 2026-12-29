import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { NvidiaNimService } from './nvidia-nim.service';

export const DEFAULT_CLOUDFLARE_MODEL = '@cf/google/embeddinggemma-2';

/** Cloudflare: 154 neurons per million tokens, 10,000 neurons a day are free, counted in UTC days. */
const NEURONS_PER_TOKEN = 154 / 1_000_000;
/** Stops short of the free amount, because other apps on the account may use some of it. */
const DAILY_NEURONS = 9_000;
/** The model reads 8,192 tokens per text; the start of a profile says the most. */
const MAX_CHARS = 10_000;

/** EmbeddingGemma expects to be told what each text is for. */
const PREFIX = { query: 'task: search result | query: ', passage: 'title: none | text: ' };

/** Turns texts into vectors for search by meaning: with Cloudflare when it is set up, otherwise with NVIDIA. */
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly cloudflare: AxiosInstance | null = null;
  readonly model: string;
  /** Kept in memory, so a restart starts counting again. */
  private used = { day: '', neurons: 0 };

  constructor(
    config: ConfigService,
    private readonly nim: NvidiaNimService,
  ) {
    const account = config.get<string>('CLOUDFLARE_ACCOUNT_ID');
    const token = config.get<string>('CLOUDFLARE_API_TOKEN');
    if (account && token) {
      this.model = config.get<string>('CLOUDFLARE_EMBEDDING_MODEL') || DEFAULT_CLOUDFLARE_MODEL;
      this.cloudflare = axios.create({
        baseURL: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/`,
        headers: { Authorization: `Bearer ${token}` },
        timeout: 60000,
      });
      this.logger.log(`Search by meaning uses Cloudflare (${this.model})`);
    } else {
      this.model = nim.embeddingModelName;
    }
  }

  isEnabled(): boolean {
    return !!this.cloudflare || this.nim.isEnabled();
  }

  /** One vector per text, in the same order. */
  async embed(texts: string[], type: 'query' | 'passage'): Promise<number[][]> {
    if (!this.cloudflare) return this.nim.embed(texts, type);

    const input = texts.map((text) => PREFIX[type] + text.slice(0, MAX_CHARS));
    // A safe guess before the call, replaced by the real count after it.
    const guess = input.reduce((sum, text) => sum + text.length, 0) * NEURONS_PER_TOKEN;
    const day = new Date().toISOString().slice(0, 10);
    if (this.used.day !== day) this.used = { day, neurons: 0 };
    if (this.used.neurons + guess > DAILY_NEURONS) {
      throw new Error("today's free Cloudflare allowance is used up");
    }

    const { data } = await this.cloudflare.post(this.model, { input });
    const answer = data?.result ?? data;
    const tokens = answer?.usage?.prompt_tokens;
    this.used.neurons += tokens ? tokens * NEURONS_PER_TOKEN : guess;

    const rows: { index: number; embedding: number[] }[] = answer?.data || [];
    const vectors = [...rows].sort((a, b) => a.index - b.index).map((r) => r.embedding);
    if (vectors.length !== texts.length || !vectors.every(Array.isArray)) {
      throw new Error('Unexpected embedding response');
    }
    return vectors;
  }
}
