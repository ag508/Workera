import { Injectable, Logger } from '@nestjs/common';
import { NvidiaNimService } from '../ai/nvidia-nim.service';

export interface NLPAnalysis {
  entities: Array<{ text: string; type: string; confidence: number }>;
  skills: string[];
  experience: Array<{ title: string; company: string; duration: string; description: string }>;
  education: Array<{ degree: string; institution: string; year: string }>;
  sentiment: { score: number; label: 'positive' | 'neutral' | 'negative' };
  keywords: string[];
  summary: string;
}

export interface TransformerEmbedding {
  embedding: number[];
  modelUsed: string;
  dimensions: number;
}

@Injectable()
export class NLPService {
  private readonly logger = new Logger(NLPService.name);

  constructor(private readonly nim: NvidiaNimService) {}

  async analyzeText(text: string): Promise<NLPAnalysis> {
    if (!this.nim.isEnabled()) return this.basicAnalysis(text);
    try {
      return await this.nim.chatJSON<NLPAnalysis>(
        'You analyze text and return ONLY valid JSON, no prose, no markdown fences.',
        `Analyze the following text. Return JSON with fields:
{
  "entities": [{"text": string, "type": "PERSON"|"ORG"|"LOCATION", "confidence": number}],
  "skills": [string],
  "experience": [{"title": string, "company": string, "duration": string, "description": string}],
  "education": [{"degree": string, "institution": string, "year": string}],
  "sentiment": {"score": number (-1..1), "label": "positive"|"neutral"|"negative"},
  "keywords": [string],
  "summary": string
}

TEXT:
${text}`,
        { maxTokens: 2500 },
      );
    } catch (error) {
      this.logger.error(`analyzeText failed: ${(error as Error).message}`);
      return this.basicAnalysis(text);
    }
  }

  async generateEmbedding(text: string): Promise<TransformerEmbedding> {
    const { embedding, model, dimensions } = await this.nim.embed(text);
    return { embedding, modelUsed: model, dimensions };
  }

  async extractQueryIntent(query: string): Promise<{
    intent: 'search' | 'filter' | 'comparison' | 'question';
    entities: string[];
    filters: Record<string, any>;
    naturalLanguage: string;
  }> {
    if (!this.nim.isEnabled()) {
      return { intent: 'search', entities: [], filters: {}, naturalLanguage: query };
    }
    try {
      return await this.nim.chatJSON(
        'Return ONLY valid JSON, no prose.',
        `Analyze this recruitment search query and extract intent + filters.

Query: "${query}"

JSON shape:
{
  "intent": "search"|"filter"|"comparison"|"question",
  "entities": [string],
  "filters": { "skills": [string], "experience": string, "location": string, "education": string },
  "naturalLanguage": string
}`,
      );
    } catch (error) {
      this.logger.error(`extractQueryIntent failed: ${(error as Error).message}`);
      return { intent: 'search', entities: [], filters: {}, naturalLanguage: query };
    }
  }

  async calculateSimilarity(text1: string, text2: string): Promise<number> {
    try {
      const [e1, e2] = await Promise.all([this.generateEmbedding(text1), this.generateEmbedding(text2)]);
      return this.cosineSimilarity(e1.embedding, e2.embedding);
    } catch (error) {
      this.logger.error(`calculateSimilarity failed: ${(error as Error).message}`);
      return 0;
    }
  }

  async extractSkills(text: string): Promise<string[]> {
    if (!this.nim.isEnabled()) return this.extractBasicSkills(text);
    try {
      const res = await this.nim.chatJSON<string[] | { skills: string[] }>(
        'You return ONLY a JSON array of skill strings. No prose, no keys.',
        `Extract all technical skills, tools, technologies, frameworks, and competencies from this text. Return a JSON array only.

TEXT:
${text}`,
      );
      if (Array.isArray(res)) return res;
      if (res && Array.isArray((res as any).skills)) return (res as any).skills;
      return [];
    } catch (error) {
      this.logger.error(`extractSkills failed: ${(error as Error).message}`);
      return this.extractBasicSkills(text);
    }
  }

  private basicAnalysis(text: string): NLPAnalysis {
    return {
      entities: [],
      skills: this.extractBasicSkills(text),
      experience: [],
      education: [],
      sentiment: { score: 0, label: 'neutral' },
      keywords: this.extractBasicKeywords(text),
      summary: text.substring(0, 200) + (text.length > 200 ? '...' : ''),
    };
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) return 0;
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    const m = Math.sqrt(na) * Math.sqrt(nb);
    return m === 0 ? 0 : dot / m;
  }

  private extractBasicSkills(text: string): string[] {
    const commonSkills = [
      'JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C#', 'Go', 'Rust',
      'React', 'Angular', 'Vue', 'Node.js', 'Express', 'NestJS', 'Django', 'Flask',
      'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Jenkins', 'Git',
      'SQL', 'MongoDB', 'PostgreSQL', 'Redis', 'Elasticsearch',
      'Machine Learning', 'Deep Learning', 'TensorFlow', 'PyTorch',
      'REST', 'GraphQL', 'Microservices', 'Agile', 'Scrum',
    ];
    return commonSkills.filter((s) => text.toLowerCase().includes(s.toLowerCase()));
  }

  private extractBasicKeywords(text: string): string[] {
    const stopWords = new Set([
      'the','a','an','and','or','but','in','on','at','to','for','of','with','by','from','as','is','was','are','were','been','be','have','has','had','do','does','did','will','would','could','should',
    ]);
    const words = text.toLowerCase().match(/\b\w+\b/g) || [];
    const freq = new Map<string, number>();
    for (const w of words) {
      if (w.length > 3 && !stopWords.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
    }
    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([w]) => w);
  }
}
