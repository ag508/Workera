import { Injectable, Logger } from '@nestjs/common';
import { NvidiaNimService } from '../ai/nvidia-nim.service';
import { EmbeddingsService, SearchResult } from '../embeddings/embeddings.service';
import { NLPService } from '../nlp/nlp.service';

export interface RAGResult {
  answer: string;
  sources: SearchResult[];
  confidence: number;
  reasoning: string;
}

export interface SemanticSearchQuery {
  query: string;
  tenantId: string;
  entityType?: 'candidate' | 'job' | 'resume';
  topK?: number;
  useRAG?: boolean;
}

export interface SemanticSearchResponse {
  results: SearchResult[];
  ragAnswer?: RAGResult;
  queryAnalysis: {
    intent: string;
    entities: string[];
    filters: Record<string, any>;
  };
  processingTime: number;
}

@Injectable()
export class SemanticSearchService {
  private readonly logger = new Logger(SemanticSearchService.name);

  constructor(
    private readonly nim: NvidiaNimService,
    private readonly embeddingsService: EmbeddingsService,
    private readonly nlpService: NLPService,
  ) {}

  async search(params: SemanticSearchQuery): Promise<SemanticSearchResponse> {
    const startTime = Date.now();
    try {
      const queryAnalysis = await this.nlpService.extractQueryIntent(params.query);
      const results = await this.embeddingsService.search(
        params.query,
        params.entityType,
        params.topK || 10,
      );

      let ragAnswer: RAGResult | undefined;
      if (params.useRAG && results.length > 0) {
        ragAnswer = await this.generateRAGAnswer(params.query, results);
      }

      const processingTime = Date.now() - startTime;
      this.logger.log(
        `Semantic search completed in ${processingTime}ms: ${results.length} results, RAG: ${!!ragAnswer}`,
      );

      return { results, ragAnswer, queryAnalysis, processingTime };
    } catch (error) {
      this.logger.error(`Semantic search failed: ${(error as Error).message}`);
      throw error;
    }
  }

  async findCandidatesForJob(
    jobDescription: string,
    tenantId: string,
    topK = 20,
  ): Promise<SemanticSearchResponse> {
    return this.search({
      query: jobDescription,
      tenantId,
      entityType: 'candidate',
      topK,
      useRAG: true,
    });
  }

  async findJobsForCandidate(
    candidateProfile: string,
    tenantId: string,
    topK = 10,
  ): Promise<SemanticSearchResponse> {
    return this.search({
      query: candidateProfile,
      tenantId,
      entityType: 'job',
      topK,
      useRAG: true,
    });
  }

  async answerQuestion(
    question: string,
    context: 'candidates' | 'jobs',
    _tenantId: string,
  ): Promise<RAGResult> {
    const entityType = context === 'candidates' ? 'candidate' : 'job';
    const results = await this.embeddingsService.search(question, entityType as any, 5);
    return this.generateRAGAnswer(question, results);
  }

  private async generateRAGAnswer(query: string, retrievedDocs: SearchResult[]): Promise<RAGResult> {
    if (!this.nim.isEnabled() || retrievedDocs.length === 0) {
      return {
        answer:
          retrievedDocs.length === 0
            ? 'No matching documents found for this query.'
            : 'AI is not configured; returning raw retrieval results only.',
        sources: retrievedDocs,
        confidence: 0,
        reasoning: 'RAG generator unavailable.',
      };
    }
    try {
      const context = retrievedDocs
        .map((d, i) => `[Document ${i + 1}] (Relevance: ${(d.score * 100).toFixed(1)}%)\n${d.text}`)
        .join('\n\n');

      const parsed = await this.nim.chatJSON<{ answer: string; confidence: number; reasoning: string }>(
        'You are a recruitment assistant. Return ONLY valid JSON.',
        `Context (Retrieved Documents):\n${context}\n\nQuestion: ${query}\n\nBased strictly on the context, answer the question. If insufficient, say so.\n\nJSON:\n{\n  "answer": string,\n  "confidence": number (0-1),\n  "reasoning": string\n}`,
      );
      return {
        answer: parsed.answer,
        sources: retrievedDocs,
        confidence: parsed.confidence ?? 0.5,
        reasoning: parsed.reasoning || '',
      };
    } catch (error) {
      this.logger.error(`generateRAGAnswer failed: ${(error as Error).message}`);
      return {
        answer: 'Failed to generate an answer from retrieved context.',
        sources: retrievedDocs,
        confidence: 0,
        reasoning: (error as Error).message,
      };
    }
  }

  async batchIndex(entityType: 'candidate' | 'job', tenantId: string) {
    try {
      const indexed =
        entityType === 'candidate'
          ? await this.embeddingsService.indexAllCandidates(tenantId)
          : await this.embeddingsService.indexAllJobs(tenantId);
      this.logger.log(`Batch indexed ${indexed} ${entityType}s for tenant ${tenantId}`);
      return { indexed, errors: 0 };
    } catch (error) {
      this.logger.error(`Batch indexing failed: ${(error as Error).message}`);
      return { indexed: 0, errors: 1 };
    }
  }

  async explainMatch(candidateText: string, jobText: string) {
    if (!this.nim.isEnabled()) {
      const similarity = await this.nlpService.calculateSimilarity(candidateText, jobText);
      return {
        matchScore: Math.round(similarity * 100),
        explanation: 'Heuristic similarity score (AI disabled).',
        strengths: [],
        weaknesses: [],
      };
    }
    try {
      return await this.nim.chatJSON<{
        matchScore: number;
        explanation: string;
        strengths: string[];
        weaknesses: string[];
      }>(
        'Return ONLY valid JSON.',
        `Analyze the fit between candidate and job. Give matchScore 0-100.\n\nCANDIDATE:\n${candidateText}\n\nJOB:\n${jobText}\n\nJSON:\n{\n  "matchScore": number,\n  "explanation": string,\n  "strengths": [string],\n  "weaknesses": [string]\n}`,
      );
    } catch (error) {
      this.logger.error(`explainMatch failed: ${(error as Error).message}`);
      const similarity = await this.nlpService.calculateSimilarity(candidateText, jobText);
      return {
        matchScore: Math.round(similarity * 100),
        explanation: 'Heuristic similarity (AI generation failed).',
        strengths: [],
        weaknesses: [],
      };
    }
  }

  getStats() {
    return this.embeddingsService.getStats();
  }
}
