import { Logger } from '@nestjs/common';
import { Pinecone, Index } from '@pinecone-database/pinecone';
import type { VectorDocument, SearchResult } from './embeddings.service';

export class PineconeAdapter {
  private readonly logger = new Logger(PineconeAdapter.name);
  private index: Index | null = null;
  private readonly indexName: string;

  constructor(apiKey: string, indexName: string) {
    this.indexName = indexName;
    try {
      const client = new Pinecone({ apiKey });
      this.index = client.index(indexName);
      this.logger.log(`Pinecone adapter initialized (index=${indexName})`);
    } catch (err) {
      this.logger.error(`Failed to initialize Pinecone: ${(err as Error).message}`);
      this.index = null;
    }
  }

  isReady(): boolean {
    return this.index !== null;
  }

  async upsert(doc: VectorDocument): Promise<void> {
    if (!this.index) return;
    await (this.index as any).upsert([
      {
        id: doc.id,
        values: doc.embedding,
        metadata: {
          ...doc.metadata,
          __text: doc.text.slice(0, 40000),
          __entityType: doc.entityType,
          __createdAt: doc.createdAt.toISOString(),
        },
      },
    ]);
  }

  async remove(id: string): Promise<void> {
    if (!this.index) return;
    try {
      await (this.index as any).deleteOne(id);
    } catch (err) {
      this.logger.warn(`Pinecone delete failed for ${id}: ${(err as Error).message}`);
    }
  }

  async query(
    queryEmbedding: number[],
    entityType: 'candidate' | 'job' | 'resume' | undefined,
    topK: number,
  ): Promise<SearchResult[]> {
    if (!this.index) return [];
    const filter = entityType ? { __entityType: { $eq: entityType } } : undefined;
    const res = await this.index.query({
      vector: queryEmbedding,
      topK,
      includeMetadata: true,
      filter,
    });
    return (res.matches || []).map((m) => {
      const md = (m.metadata || {}) as Record<string, any>;
      const text = (md.__text as string) || '';
      const et = (md.__entityType as string) || 'candidate';
      const clean = { ...md };
      delete clean.__text;
      delete clean.__entityType;
      delete clean.__createdAt;
      return {
        id: m.id,
        score: m.score ?? 0,
        text,
        metadata: clean,
        entityType: et,
      };
    });
  }

  get name(): string {
    return `pinecone:${this.indexName}`;
  }
}
