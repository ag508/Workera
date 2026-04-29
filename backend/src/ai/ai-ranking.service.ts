import { Injectable, Logger } from '@nestjs/common';
import { NvidiaNimService } from './nvidia-nim.service';

export interface CandidateRanking {
  candidateId: string;
  candidateName: string;
  score: number;
  reasoning: string;
  strengths: string[];
  weaknesses: string[];
  recommendation: 'strong_match' | 'good_match' | 'moderate_match' | 'weak_match' | 'poor_match';
  skillMatchPercentage: number;
  experienceMatch: string;
}

export interface RankedCandidateList {
  jobId: string;
  jobTitle: string;
  rankings: CandidateRanking[];
  totalCandidates: number;
  generatedAt: Date;
}

@Injectable()
export class AIRankingService {
  private readonly logger = new Logger(AIRankingService.name);

  constructor(private readonly nim: NvidiaNimService) {}

  async rankCandidate(
    candidateData: {
      id: string;
      firstName: string;
      lastName: string;
      skills: string[];
      resumeText: string;
      experience?: any[];
      education?: any[];
    },
    jobRequirements: {
      title: string;
      description: string;
      requiredSkills: string[];
      preferredSkills?: string[];
      experienceYears?: number;
    },
  ): Promise<CandidateRanking> {
    if (!this.nim.isEnabled()) {
      return this.fallbackRanking(candidateData, jobRequirements);
    }

    try {
      const user = `JOB REQUIREMENTS:
Title: ${jobRequirements.title}
Description: ${jobRequirements.description}
Required Skills: ${jobRequirements.requiredSkills.join(', ')}
${jobRequirements.preferredSkills ? `Preferred Skills: ${jobRequirements.preferredSkills.join(', ')}` : ''}
${jobRequirements.experienceYears ? `Required Experience: ${jobRequirements.experienceYears} years` : ''}

CANDIDATE PROFILE:
Name: ${candidateData.firstName} ${candidateData.lastName}
Skills: ${candidateData.skills.join(', ')}
Resume Summary:
${candidateData.resumeText.substring(0, 2000)}

Return JSON only:
{
  "score": <0-100>,
  "reasoning": string,
  "strengths": [string],
  "weaknesses": [string],
  "recommendation": "strong_match"|"good_match"|"moderate_match"|"weak_match"|"poor_match",
  "skillMatchPercentage": <0-100>,
  "experienceMatch": string
}

Scoring: 90-100 exceptional, 75-89 strong, 60-74 good, 40-59 moderate, 0-39 poor.`;

      const analysis = await this.nim.chatJSON<any>(
        'You are an expert HR professional and recruitment AI. Respond ONLY with valid JSON.',
        user,
      );

      return {
        candidateId: candidateData.id,
        candidateName: `${candidateData.firstName} ${candidateData.lastName}`,
        score: analysis.score,
        reasoning: analysis.reasoning,
        strengths: analysis.strengths || [],
        weaknesses: analysis.weaknesses || [],
        recommendation: analysis.recommendation || 'moderate_match',
        skillMatchPercentage: analysis.skillMatchPercentage || 0,
        experienceMatch: analysis.experienceMatch || 'Unknown',
      };
    } catch (error) {
      this.logger.error(`rankCandidate failed: ${(error as Error).message}`);
      return this.fallbackRanking(candidateData, jobRequirements);
    }
  }

  async rankMultipleCandidates(
    candidates: Array<{
      id: string;
      firstName: string;
      lastName: string;
      skills: string[];
      resumeText: string;
      experience?: any[];
      education?: any[];
    }>,
    jobRequirements: {
      id: string;
      title: string;
      description: string;
      requiredSkills: string[];
      preferredSkills?: string[];
      experienceYears?: number;
    },
  ): Promise<RankedCandidateList> {
    this.logger.log(`Ranking ${candidates.length} candidates for job ${jobRequirements.id}`);
    const rankings: CandidateRanking[] = [];
    for (const candidate of candidates) {
      try {
        rankings.push(await this.rankCandidate(candidate, jobRequirements));
        await new Promise((r) => setTimeout(r, 300));
      } catch (e) {
        this.logger.error(`Failed to rank candidate ${candidate.id}: ${(e as Error).message}`);
      }
    }
    rankings.sort((a, b) => b.score - a.score);
    return {
      jobId: jobRequirements.id,
      jobTitle: jobRequirements.title,
      rankings,
      totalCandidates: candidates.length,
      generatedAt: new Date(),
    };
  }

  private fallbackRanking(
    candidateData: { id: string; firstName: string; lastName: string; skills: string[]; resumeText: string },
    jobRequirements: { title: string; description: string; requiredSkills: string[]; preferredSkills?: string[] },
  ): CandidateRanking {
    const candidateSkills = candidateData.skills.map((s) => s.toLowerCase());
    const requiredSkills = jobRequirements.requiredSkills.map((s) => s.toLowerCase());
    const preferredSkills = (jobRequirements.preferredSkills || []).map((s) => s.toLowerCase());

    const requiredMatches = requiredSkills.filter((skill) =>
      candidateSkills.some((cs) => cs.includes(skill) || skill.includes(cs)),
    ).length;
    const preferredMatches = preferredSkills.filter((skill) =>
      candidateSkills.some((cs) => cs.includes(skill) || skill.includes(cs)),
    ).length;

    const requiredMatchPercent = requiredSkills.length > 0 ? (requiredMatches / requiredSkills.length) * 100 : 50;
    const preferredMatchPercent = preferredSkills.length > 0 ? (preferredMatches / preferredSkills.length) * 100 : 0;
    const score = Math.round(requiredMatchPercent * 0.7 + preferredMatchPercent * 0.3);

    let recommendation: CandidateRanking['recommendation'];
    if (score >= 90) recommendation = 'strong_match';
    else if (score >= 75) recommendation = 'good_match';
    else if (score >= 60) recommendation = 'moderate_match';
    else if (score >= 40) recommendation = 'weak_match';
    else recommendation = 'poor_match';

    const matchedSkills = candidateSkills.filter((cs) =>
      requiredSkills.some((rs) => cs.includes(rs) || rs.includes(cs)) ||
      preferredSkills.some((ps) => cs.includes(ps) || ps.includes(cs)),
    );
    const missingSkills = requiredSkills.filter(
      (rs) => !candidateSkills.some((cs) => cs.includes(rs) || rs.includes(cs)),
    );

    return {
      candidateId: candidateData.id,
      candidateName: `${candidateData.firstName} ${candidateData.lastName}`,
      score,
      reasoning: `Basic skill matching: ${requiredMatches}/${requiredSkills.length} required skills matched`,
      strengths: matchedSkills.length
        ? [`Has ${matchedSkills.length} relevant skills: ${matchedSkills.slice(0, 5).join(', ')}`]
        : ['Experience in the field'],
      weaknesses: missingSkills.length
        ? [`Missing ${missingSkills.length} required skills: ${missingSkills.slice(0, 3).join(', ')}`]
        : ['No significant weaknesses identified'],
      recommendation,
      skillMatchPercentage: requiredMatchPercent,
      experienceMatch: 'Heuristic assessment (AI unavailable)',
    };
  }
}
