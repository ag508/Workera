import { Injectable, Logger } from '@nestjs/common';
import { NvidiaNimService } from './nvidia-nim.service';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly nim: NvidiaNimService) {}

  async generateJobDescription(
    jobTitle: string,
    company?: string,
    requirements?: string[],
  ): Promise<string> {
    if (!this.nim.isEnabled()) {
      return this.getMockJobDescription(jobTitle, company);
    }
    try {
      const user =
        `Job Title: ${jobTitle}\n` +
        (company ? `Company: ${company}\n` : '') +
        (requirements?.length
          ? `Additional Requirements: ${requirements.join(', ')}\n`
          : '') +
        '\nCreate a detailed job description with these sections:\n' +
        '1. About the Role (2-3 sentences)\n' +
        '2. Key Responsibilities (5-7 bullets)\n' +
        '3. Required Qualifications (4-6 bullets)\n' +
        '4. Preferred Qualifications (3-4 bullets)\n' +
        '5. What We Offer (4-5 bullets)\n' +
        '6. How to Apply\n\n' +
        'Return clean Markdown with headings and bullets. Professional, engaging, ATS-friendly.';

      return await this.nim.chat(
        [
          {
            role: 'system',
            content:
              'You are an expert HR professional who writes world-class job descriptions.',
          },
          { role: 'user', content: user },
        ],
        { temperature: 0.7, maxTokens: 1800 },
      );
    } catch (error) {
      this.logger.error(`generateJobDescription failed: ${(error as Error).message}`);
      return this.getMockJobDescription(jobTitle, company);
    }
  }

  async analyzeResume(resumeText: string, jobDescription: string): Promise<any> {
    if (!this.nim.isEnabled()) return this.getMockResumeAnalysis();
    try {
      return await this.nim.chatJSON(
        'You are an expert recruiter. Respond ONLY with valid JSON, no prose.',
        `Assess how well this resume matches the job.\n\nJOB DESCRIPTION:\n${jobDescription}\n\nRESUME:\n${resumeText}\n\nReturn JSON: { "matchScore": <0-100>, "strengths": [string], "gaps": [string], "recommendation": string }`,
      );
    } catch (error) {
      this.logger.error(`analyzeResume failed: ${(error as Error).message}`);
      return this.getMockResumeAnalysis();
    }
  }

  async parseResume(resumeText: string): Promise<any> {
    if (!this.nim.isEnabled()) return this.getMockParsedResume();
    try {
      return await this.nim.chatJSON(
        'You are an expert resume parser. Respond ONLY with valid JSON.',
        `Extract structured information from this resume.\n\nRESUME:\n${resumeText}\n\nReturn JSON:\n{\n  "summary": string,\n  "experience": [{ "company": string, "position": string, "startDate": string, "endDate": string, "description": string }],\n  "education": [{ "institution": string, "degree": string, "field": string, "year": string }],\n  "skills": [string],\n  "certifications": [string]\n}\nEmpty arrays/strings for missing fields.`,
        { maxTokens: 2500 },
      );
    } catch (error) {
      this.logger.error(`parseResume failed: ${(error as Error).message}`);
      return this.getMockParsedResume();
    }
  }

  private getMockJobDescription(title: string, company?: string): string {
    return `# ${title}

## About the Role
Join ${company || 'our team'} as a ${title}. We are looking for a passionate individual to drive innovation and success.

## Key Responsibilities
- Collaborate with cross-functional teams
- Design and implement scalable solutions
- Monitor performance and ensure reliability
- Mentor junior team members

## Required Qualifications
- Bachelor's degree in related field
- 3+ years of experience
- Strong problem-solving skills
- Excellent communication abilities

## What We Offer
- Competitive salary
- Remote work options
- Health insurance
- Professional development budget`;
  }

  private getMockResumeAnalysis() {
    return {
      matchScore: 85,
      strengths: ['Relevant experience', 'Strong educational background', 'Key skills present'],
      gaps: ['Lack of specific certification'],
      recommendation: 'Strong candidate, proceed to interview.',
    };
  }

  private getMockParsedResume() {
    return {
      summary: 'Experienced professional with a strong track record.',
      experience: [
        {
          company: 'Tech Corp',
          position: 'Senior Developer',
          startDate: '2020',
          endDate: 'Present',
          description: 'Led development of key features.',
        },
      ],
      education: [
        {
          institution: 'State University',
          degree: 'Bachelor of Science',
          field: 'Computer Science',
          year: '2019',
        },
      ],
      skills: ['JavaScript', 'TypeScript', 'React', 'Node.js'],
      certifications: ['AWS Certified Solutions Architect'],
    };
  }
}
