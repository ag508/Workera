import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  model?: string;
}

@Injectable()
export class NvidiaNimService {
  private readonly logger = new Logger(NvidiaNimService.name);
  private readonly client: AxiosInstance | null;
  private readonly chatModel: string;
  private readonly embeddingModel: string;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('NVIDIA_NIM_API_KEY');
    const baseUrl =
      this.configService.get<string>('NVIDIA_NIM_BASE_URL') ||
      'https://integrate.api.nvidia.com/v1';
    this.chatModel =
      this.configService.get<string>('QWEN_AI_MODEL') || 'qwen/qwen3.5-122b-a10b';
    this.embeddingModel =
      this.configService.get<string>('NVIDIA_NIM_EMBEDDING_MODEL') ||
      'nvidia/nv-embedqa-e5-v5';

    if (!apiKey) {
      this.logger.warn(
        'NVIDIA_NIM_API_KEY not set. AI features will use deterministic fallbacks.',
      );
      this.client = null;
      this.enabled = false;
    } else {
      this.client = axios.create({
        baseURL: baseUrl,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        timeout: 60000,
      });
      this.enabled = true;
      this.logger.log(
        `NVIDIA NIM initialized (chat=${this.chatModel}, embed=${this.embeddingModel})`,
      );
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Low-level chat completion call. */
  async chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string> {
    if (!this.client) {
      throw new Error('NVIDIA NIM client not configured');
    }
    const { data } = await this.client.post('/chat/completions', {
      model: opts.model || this.chatModel,
      messages,
      temperature: opts.temperature ?? 0.4,
      max_tokens: opts.maxTokens ?? 2048,
      top_p: opts.topP ?? 0.9,
      stream: false,
    });
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error('Unexpected NIM response shape');
    }
    return content;
  }

  /** Chat returning parsed JSON. Tolerates markdown fences and trailing prose. */
  async chatJSON<T = any>(
    system: string,
    user: string,
    opts: ChatOptions = {},
  ): Promise<T> {
    const raw = await this.chat(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { temperature: 0.2, ...opts },
    );
    return this.parseJSON<T>(raw);
  }

  parseJSON<T = any>(raw: string): T {
    let s = raw.trim();
    if (s.startsWith('```')) {
      s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
    }
    // Fall back to first {...} or [...] block.
    const objMatch = s.match(/\{[\s\S]*\}/);
    const arrMatch = s.match(/\[[\s\S]*\]/);
    const candidate =
      s.startsWith('{') || s.startsWith('[')
        ? s
        : objMatch
          ? objMatch[0]
          : arrMatch
            ? arrMatch[0]
            : s;
    try {
      return JSON.parse(candidate) as T;
    } catch (err) {
      throw new Error(`Failed to parse JSON from NIM response: ${(err as Error).message}`);
    }
  }

  /** Embedding vector. Uses NVIDIA NIM embedding model when available. */
  async embed(text: string): Promise<{ embedding: number[]; model: string; dimensions: number }> {
    if (!this.client) {
      return this.deterministicEmbedding(text);
    }
    try {
      const { data } = await this.client.post('/embeddings', {
        model: this.embeddingModel,
        input: [text],
        input_type: 'query',
        encoding_format: 'float',
        truncate: 'END',
      });
      const vec: number[] = data?.data?.[0]?.embedding;
      if (!Array.isArray(vec)) throw new Error('Invalid embedding shape');
      return { embedding: vec, model: this.embeddingModel, dimensions: vec.length };
    } catch (err) {
      this.logger.warn(
        `Embedding via NIM failed (${(err as Error).message}); using deterministic fallback`,
      );
      return this.deterministicEmbedding(text);
    }
  }

  /**
   * Deterministic 384-dim pseudo-embedding: hashes tokens into buckets.
   * Not semantic-quality, but stable and non-zero so cosine similarity produces
   * meaningful relative ordering for lexical overlap when the real model is unavailable.
   */
  private deterministicEmbedding(text: string): {
    embedding: number[];
    model: string;
    dimensions: number;
  } {
    const dim = 384;
    const vec = new Array<number>(dim).fill(0);
    const tokens = text
      .toLowerCase()
      .match(/[a-z0-9+#.]{2,}/g) || [];
    for (const tok of tokens) {
      let h = 2166136261;
      for (let i = 0; i < tok.length; i++) {
        h ^= tok.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const idx = Math.abs(h) % dim;
      vec[idx] += 1;
    }
    // L2 normalize
    let norm = 0;
    for (const v of vec) norm += v * v;
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < dim; i++) vec[i] /= norm;
    return { embedding: vec, model: 'deterministic-fallback', dimensions: dim };
  }
}
