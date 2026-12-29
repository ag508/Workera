import { Injectable, Logger } from '@nestjs/common';
import { NvidiaNimService } from './nvidia-nim.service';

export interface JobDescriptionInput {
  jobTitle: string;
  company?: string;
  location?: string;
  skills?: string[];
  requirements?: string[];
}

export interface FitAssessment {
  matchScore: number;
  strengths: string[];
  gaps: string[];
  recommendation: string;
}

/** Every answer says where it came from; nothing is made up when the model is unavailable. */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly nim: NvidiaNimService) {}

  isEnabled(): boolean {
    return this.nim.isEnabled();
  }

  async generateJobDescription(
    input: JobDescriptionInput,
  ): Promise<{ jobDescription: string; source: 'ai' | 'template' }> {
    if (this.nim.isEnabled()) {
      try {
        const jobDescription = await this.nim.chat(
          [
            {
              role: 'system',
              content:
                'You write clear, specific job descriptions. Never invent salaries, benefits, company facts or years of experience: use only what you are given.',
            },
            {
              role: 'user',
              content: [
                `Job title: ${input.jobTitle}`,
                input.company && `Company: ${input.company}`,
                input.location && `Location: ${input.location}`,
                input.skills?.length && `Skills: ${input.skills.join(', ')}`,
                input.requirements?.length && `Requirements: ${input.requirements.join('; ')}`,
                '\nWrite Markdown with the sections "About the role", "What you will do" and "What you bring".',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ],
          { temperature: 0.6, maxTokens: 1500 },
        );
        return { jobDescription, source: 'ai' };
      } catch (error) {
        this.logger.error(`generateJobDescription failed: ${error.message}`);
      }
    }
    return { jobDescription: this.template(input), source: 'template' };
  }

  /** Null when the model is off or fails; callers then fall back to comparing skills. */
  async assessFit(resumeText: string, job: string): Promise<FitAssessment | null> {
    if (!this.nim.isEnabled()) return null;
    try {
      const result = await this.nim.chatJSON<FitAssessment>(
        'You are an expert recruiter. Judge only job-related evidence. Respond ONLY with valid JSON.',
        `Assess how well this resume matches the job.\n\nJOB:\n${job}\n\nRESUME:\n${resumeText}\n\nReturn JSON: { "matchScore": <0-100>, "strengths": [string], "gaps": [string], "recommendation": string }`,
      );
      const score = Number(result.matchScore);
      if (!Number.isFinite(score)) throw new Error('no score in the answer');
      return {
        matchScore: Math.max(0, Math.min(100, Math.round(score))),
        strengths: result.strengths || [],
        gaps: result.gaps || [],
        recommendation: result.recommendation || '',
      };
    } catch (error) {
      this.logger.error(`assessFit failed: ${error.message}`);
      return null;
    }
  }

  private template({ jobTitle, company, location, skills, requirements }: JobDescriptionInput): string {
    const bring = [...(requirements || []), ...(skills || []).map((s) => `Experience with ${s}`)];
    const place = location ? ` in ${location}` : '';
    return [
      '## About the role',
      `${company || 'We'} ${company ? 'is' : 'are'} looking for a ${jobTitle}${place}. [Describe the team and why this role exists.]`,
      '## What you will do',
      '- [Main responsibility]\n- [Second responsibility]\n- [Who you will work with]',
      '## What you bring',
      bring.length ? bring.map((b) => `- ${b}`).join('\n') : '- [Must-have skill or experience]',
    ].join('\n\n');
  }
}
