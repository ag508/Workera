import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource, ILike } from 'typeorm';
import { EmbeddingService } from '../ai/embedding.service';
import { CandidateEmbedding } from '../database/entities/candidate-embedding.entity';
import { Candidate } from '../database/entities/candidate.entity';
import { Job } from '../database/entities/job.entity';
import { JobRequisition } from '../database/entities/requisitions';

const FILLER = new Set(
  'a an and are as at by candidate candidates developer developers engineer engineers experience experienced find for from has have in is looking me need of on or people person show that the to want who with years year'.split(' '),
);
/** New or changed profiles embedded per search; the rest follow with the next searches. */
const MAX_NEW_VECTORS = 200;
const BATCH = 50;

const tokens = (text: string): string[] =>
  (text || '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.]*/gu)?.map((t) => t.replace(/\.+$/, '')) || [];

const cosine = (a: number[], b: number[]) => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};

interface Entry {
  candidate: Candidate;
  text: string;
  words: Set<string>;
}

/**
 * Candidate search over skills, profile and resume text. Words are always
 * matched, which makes every result explainable; with an AI key the meaning of
 * the query counts as well. Vectors live in the database beside the candidate,
 * so they are always limited to one company and disappear with the person.
 *
 * Every profile of the company is compared in memory. That is comfortable for
 * thousands of candidates; for far more, move the vectors to pgvector.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly embedding: EmbeddingService,
  ) {}

  async candidates(tenantId: string, query: string, limit = 20) {
    const all = [...new Set(tokens(query))];
    const meaningful = all.filter((t) => !FILLER.has(t));
    const terms = meaningful.length ? meaningful : all;
    const entries = await this.entries(tenantId);
    const similarity = await this.similarity(tenantId, query, entries);

    const results = entries
      .map(({ candidate, words }) => {
        const matched = terms.filter((t) => words.has(t));
        const byWord = terms.length ? matched.length / terms.length : 0;
        const meaning = similarity?.get(candidate.id);
        return {
          candidate,
          matched,
          score: Math.round((meaning === undefined ? byWord : byWord * 0.4 + meaning * 0.6) * 100),
        };
      })
      .filter((r) => r.matched.length || similarity)
      .sort((a, b) => b.score - a.score || b.candidate.createdAt.getTime() - a.candidate.createdAt.getTime())
      .slice(0, limit)
      .map(({ candidate, ...rest }) => ({
        ...rest,
        candidate: {
          id: candidate.id,
          firstName: candidate.firstName,
          lastName: candidate.lastName,
          email: candidate.email,
          location: candidate.location,
          skills: candidate.skills || [],
        },
      }));
    return { mode: similarity ? 'semantic' : 'keyword', terms, results };
  }

  /** The search box in the header. */
  async everything(tenantId: string, q: string) {
    const like = ILike(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    const { manager } = this.dataSource;
    const [candidates, jobs, requisitions] = await Promise.all([
      manager
        .createQueryBuilder(Candidate, 'c')
        .select(['c.id', 'c.firstName', 'c.lastName', 'c.email'])
        .where('c.tenantId = :tenantId', { tenantId })
        .andWhere(`(c.firstName || ' ' || c.lastName || ' ' || c.email) ILIKE :like`, { like: like.value })
        .orderBy('c.createdAt', 'DESC')
        .take(6)
        .getMany(),
      manager.find(Job, {
        select: { id: true, title: true, status: true, location: true },
        where: { tenantId, title: like },
        order: { createdAt: 'DESC' },
        take: 6,
      }),
      manager.find(JobRequisition, {
        select: { id: true, requisitionNumber: true, jobTitle: true, status: true },
        where: [
          { tenantId, jobTitle: like },
          { tenantId, requisitionNumber: like },
        ],
        order: { createdAt: 'DESC' },
        take: 6,
      }),
    ]);
    return { candidates, jobs, requisitions };
  }

  private async entries(tenantId: string): Promise<Entry[]> {
    const candidates = await this.dataSource.manager.find(Candidate, {
      where: { tenantId },
      relations: { resumes: true },
      order: { resumes: { createdAt: 'DESC' } },
    });
    return candidates.map((candidate) => {
      const resume = candidate.resumes[0];
      const text = [
        `${candidate.firstName} ${candidate.lastName}`,
        candidate.location,
        (candidate.skills || []).join(', '),
        (candidate.tags || []).join(', '),
        candidate.profile?.summary,
        resume?.rawText,
      ]
        .filter(Boolean)
        .join('\n');
      return { candidate, text, words: new Set(tokens(text)) };
    });
  }

  /** Similarity per candidate, or null when no AI is available. */
  private async similarity(tenantId: string, query: string, entries: Entry[]) {
    if (!this.embedding.isEnabled() || !entries.length) return null;
    const vectors = this.dataSource.getRepository(CandidateEmbedding);
    try {
      const stored = new Map((await vectors.findBy({ tenantId })).map((v) => [v.candidateId, v]));
      const hash = (text: string) =>
        createHash('sha256').update(`${this.embedding.model}\n${text}`).digest('hex');
      const stale = entries
        .filter((e) => stored.get(e.candidate.id)?.hash !== hash(e.text))
        .slice(0, MAX_NEW_VECTORS);
      for (let i = 0; i < stale.length; i += BATCH) {
        const batch = stale.slice(i, i + BATCH);
        const embedded = await this.embedding.embed(batch.map((e) => e.text), 'passage');
        const saved = await vectors.save(
          batch.map((e, n) => ({
            candidateId: e.candidate.id,
            tenantId,
            hash: hash(e.text),
            vector: embedded[n],
          })),
        );
        saved.forEach((v) => stored.set(v.candidateId, v as CandidateEmbedding));
      }
      const [target] = await this.embedding.embed([query], 'query');
      return new Map(
        entries
          .filter((e) => stored.get(e.candidate.id)?.vector.length === target.length)
          .map((e) => [e.candidate.id, Math.max(0, cosine(target, stored.get(e.candidate.id).vector))]),
      );
    } catch (error) {
      this.logger.warn(`Semantic search unavailable, using words only: ${error.message}`);
      return null;
    }
  }
}
