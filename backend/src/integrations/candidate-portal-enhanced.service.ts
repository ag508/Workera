import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CandidateUser } from '../database/entities/candidate-user.entity';
import { Job, JobStatus } from '../database/entities/job.entity';
import { FilesService, hasText, ResumeUploadDto } from '../files/files.service';
import { AIResumeParserService, ParsedResumeData, jobCriteria } from '../candidates/ai-resume-parser.service';
export interface CandidateProfile {
  personalInfo: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    location: string;
    title: string;
    linkedinUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
    profilePictureUrl?: string;
  };
  summary: string;
  totalYearsOfExperience: number;
  experience: any[];
  education: any[];
  skills: {
    technical: string[];
    soft: string[];
    languages: string[];
    tools: string[];
  };
  certifications: any[];
  projects: any[];
  resumeUrl?: string;
  profileCompleteness: number;
}

export interface JobRecommendation {
  job: Job;
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  experienceMatch: boolean;
  recommendation: string;
}

@Injectable()
export class CandidatePortalEnhancedService {
  private readonly logger = new Logger(CandidatePortalEnhancedService.name);

  constructor(
    @InjectRepository(CandidateUser)
    private candidateUserRepository: Repository<CandidateUser>,
    @InjectRepository(Job)
    private jobRepository: Repository<Job>,
    private aiResumeParser: AIResumeParserService,
    private files: FilesService,
  ) {}

  /** Reads a resume without storing anything. */
  async parseResume(upload: ResumeUploadDto): Promise<ParsedResumeData & { readable: boolean }> {
    const { text } = await this.files.readResume(upload);
    return { ...(await this.aiResumeParser.parseResumeWithAI(text)), readable: hasText(text) };
  }

  /** Keeps the file on the candidate's account and fills their profile from it. */
  async importAndParseResume(
    candidateId: string,
    tenantId: string,
    upload: ResumeUploadDto,
  ): Promise<ParsedResumeData & { readable: boolean }> {
    const file = await this.files.readResume(upload);
    const parsed = await this.aiResumeParser.parseResumeWithAI(file.text);
    const { manager } = this.candidateUserRepository;
    const stored = await this.files.store(manager, tenantId, file, candidateId);
    await this.candidateUserRepository.update(candidateId, { resumeUrl: `/files/${stored.id}` });
    await this.updateCandidateFromParsedResume(candidateId, tenantId, parsed);
    return { ...parsed, readable: hasText(file.text) };
  }

  /**
   * Update candidate profile from parsed resume data
   */
  async updateCandidateFromParsedResume(
    candidateId: string,
    tenantId: string,
    parsedData: ParsedResumeData,
  ): Promise<CandidateUser> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    // Only update fields that are empty or if new data is available
    if (!candidate.firstName && parsedData.personalInfo.firstName) {
      candidate.firstName = parsedData.personalInfo.firstName;
    }
    if (!candidate.lastName && parsedData.personalInfo.lastName) {
      candidate.lastName = parsedData.personalInfo.lastName;
    }
    if (!candidate.phone && parsedData.personalInfo.phone) {
      candidate.phone = parsedData.personalInfo.phone;
    }
    if (!candidate.location && parsedData.personalInfo.location) {
      candidate.location = parsedData.personalInfo.location;
    }
    if (!candidate.linkedinUrl && parsedData.personalInfo.linkedinUrl) {
      candidate.linkedinUrl = parsedData.personalInfo.linkedinUrl;
    }
    if (!candidate.githubUrl && parsedData.personalInfo.githubUrl) {
      candidate.githubUrl = parsedData.personalInfo.githubUrl;
    }
    if (!candidate.portfolioUrl && parsedData.personalInfo.portfolioUrl) {
      candidate.portfolioUrl = parsedData.personalInfo.portfolioUrl;
    }
    if (!candidate.bio && parsedData.summary) {
      candidate.bio = parsedData.summary;
    }

    // Merge skills
    const existingSkills = candidate.skills || [];
    const allNewSkills = [
      ...parsedData.skills.technical,
      ...parsedData.skills.soft,
      ...parsedData.skills.tools,
    ];
    candidate.skills = [...new Set([...existingSkills, ...allNewSkills])];

    // Store full parsed data in a JSON field (experience, education, etc.)
    const extendedProfile = {
      experience: parsedData.experience,
      education: parsedData.education,
      certifications: parsedData.certifications,
      projects: parsedData.projects,
      totalYearsOfExperience: parsedData.totalYearsOfExperience,
      skillsDetailed: parsedData.skills,
    };

    candidate.profileData = extendedProfile;

    return this.candidateUserRepository.save(candidate);
  }

  /**
   * Get enhanced candidate profile with all data
   */
  async getEnhancedProfile(
    candidateId: string,
    tenantId: string,
  ): Promise<CandidateProfile> {
    const candidate = await this.candidateUserRepository.findOne({
      where: { id: candidateId, tenantId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    const profileData = candidate.profileData || {};

    // Calculate profile completeness
    const completeness = this.calculateProfileCompleteness(candidate, profileData);

    return {
      personalInfo: {
        firstName: candidate.firstName,
        lastName: candidate.lastName,
        email: candidate.email,
        phone: candidate.phone || '',
        location: candidate.location || '',
        title: profileData.currentTitle || '',
        linkedinUrl: candidate.linkedinUrl,
        githubUrl: candidate.githubUrl,
        portfolioUrl: candidate.portfolioUrl,
        profilePictureUrl: candidate.profilePictureUrl,
      },
      summary: candidate.bio || '',
      totalYearsOfExperience: profileData.totalYearsOfExperience || 0,
      experience: profileData.experience || [],
      education: profileData.education || [],
      skills: profileData.skillsDetailed || {
        technical: candidate.skills || [],
        soft: [],
        languages: [],
        tools: [],
      },
      certifications: profileData.certifications || [],
      projects: profileData.projects || [],
      resumeUrl: candidate.resumeUrl,
      profileCompleteness: completeness,
    };
  }

  /**
   * Calculate profile completeness percentage
   */
  private calculateProfileCompleteness(candidate: CandidateUser, profileData: any): number {
    const weights = {
      firstName: 5,
      lastName: 5,
      email: 5,
      phone: 5,
      location: 5,
      bio: 10,
      skills: 15,
      experience: 20,
      education: 15,
      linkedin: 5,
      resumeUrl: 10,
    };

    let score = 0;
    let total = 0;

    // Basic info
    if (candidate.firstName) score += weights.firstName;
    total += weights.firstName;

    if (candidate.lastName) score += weights.lastName;
    total += weights.lastName;

    if (candidate.email) score += weights.email;
    total += weights.email;

    if (candidate.phone) score += weights.phone;
    total += weights.phone;

    if (candidate.location) score += weights.location;
    total += weights.location;

    if (candidate.bio) score += weights.bio;
    total += weights.bio;

    if (candidate.skills && candidate.skills.length > 0) score += weights.skills;
    total += weights.skills;

    if (profileData.experience && profileData.experience.length > 0) score += weights.experience;
    total += weights.experience;

    if (profileData.education && profileData.education.length > 0) score += weights.education;
    total += weights.education;

    if (candidate.linkedinUrl) score += weights.linkedin;
    total += weights.linkedin;

    if (candidate.resumeUrl) score += weights.resumeUrl;
    total += weights.resumeUrl;

    return Math.round((score / total) * 100);
  }

  /**
   * Get AI-powered job recommendations based on resume
   */
  async getJobRecommendations(
    candidateId: string,
    tenantId: string,
    options?: {
      limit?: number;
      location?: string;
      jobType?: string;
    },
  ): Promise<JobRecommendation[]> {
    const profile = await this.getEnhancedProfile(candidateId, tenantId);

    // Get available jobs
    const query = this.jobRepository
      .createQueryBuilder('job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('job.status = :status', { status: JobStatus.POSTED });

    if (options?.location) {
      query.andWhere('job.location ILIKE :location', { location: `%${options.location}%` });
    }

    const jobs = await query
      .orderBy('job.createdAt', 'DESC')
      .limit(50)
      .getMany();

    // Calculate match scores for each job
    const recommendations: JobRecommendation[] = [];

    for (const job of jobs) {
      const { skills: jobSkills, minExperience = this.extractMinExperience(job.description || '') } =
        jobCriteria(job);

      const matchResult = await this.aiResumeParser.calculateJobMatchScore(
        {
          personalInfo: profile.personalInfo,
          summary: profile.summary,
          totalYearsOfExperience: profile.totalYearsOfExperience,
          experience: profile.experience,
          education: profile.education,
          skills: profile.skills,
          certifications: profile.certifications,
          projects: profile.projects,
        },
        {
          skills: jobSkills,
          minExperience,
        },
      );

      recommendations.push({
        job,
        matchScore: matchResult.score,
        matchedSkills: matchResult.matchedSkills,
        missingSkills: matchResult.missingSkills,
        experienceMatch: matchResult.breakdown.experienceMatch >= 70,
        recommendation: matchResult.recommendations[0] || 'Good match for your profile!',
      });
    }

    // Sort by match score and return top results
    recommendations.sort((a, b) => b.matchScore - a.matchScore);

    return recommendations.slice(0, options?.limit || 10);
  }

  /**
   * AI-powered job search based on natural language query
   */
  async searchJobsWithAI(
    tenantId: string,
    query: string,
    candidateId?: string,
  ): Promise<{
    jobs: Array<Job & { matchScore?: number; relevanceReason?: string }>;
    suggestions: string[];
  }> {
    // Extract search criteria from natural language query
    const searchCriteria = await this.parseSearchQuery(query);

    // Build database query
    const dbQuery = this.jobRepository
      .createQueryBuilder('job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('job.status = :status', { status: JobStatus.POSTED });

    if (searchCriteria.keywords.length > 0) {
      const keywordConditions = searchCriteria.keywords.map((keyword, index) => {
        dbQuery.setParameter(`keyword${index}`, `%${keyword}%`);
        return `(job.title ILIKE :keyword${index} OR job.description ILIKE :keyword${index})`;
      });
      dbQuery.andWhere(`(${keywordConditions.join(' OR ')})`);
    }

    if (searchCriteria.location) {
      dbQuery.andWhere('job.location ILIKE :location', {
        location: `%${searchCriteria.location}%`,
      });
    }

    const jobs = await dbQuery
      .orderBy('job.createdAt', 'DESC')
      .limit(20)
      .getMany();

    // If candidate is logged in, calculate match scores
    let enrichedJobs: Array<Job & { matchScore?: number; relevanceReason?: string }> = jobs;

    if (candidateId) {
      try {
        const profile = await this.getEnhancedProfile(candidateId, tenantId);
        enrichedJobs = await Promise.all(jobs.map(async (job) => {
          const matchResult = await this.aiResumeParser.calculateJobMatchScore(
            {
              personalInfo: profile.personalInfo,
              summary: profile.summary,
              totalYearsOfExperience: profile.totalYearsOfExperience,
              experience: profile.experience,
              education: profile.education,
              skills: profile.skills,
              certifications: profile.certifications,
              projects: profile.projects,
            },
            jobCriteria(job),
          );

          return {
            ...job,
            matchScore: matchResult.score,
            relevanceReason: matchResult.matchedSkills.length > 0
              ? `Matches your skills: ${matchResult.matchedSkills.slice(0, 3).join(', ')}`
              : 'Based on your search criteria',
          };
        }));

        // Sort by match score
        enrichedJobs.sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
      } catch (error) {
        this.logger.warn('Could not calculate match scores', error);
      }
    }

    // Generate search suggestions
    const suggestions = this.generateSearchSuggestions(query, jobs);

    return { jobs: enrichedJobs, suggestions };
  }

  /**
   * Parse natural language search query
   */
  private async parseSearchQuery(query: string): Promise<{
    keywords: string[];
    location?: string;
    jobType?: string;
    experience?: string;
    salary?: { min?: number; max?: number };
  }> {
    // Simple keyword extraction
    const keywords: string[] = [];
    let location: string | undefined;
    let jobType: string | undefined;

    // Check for location patterns
    const locationPatterns = [
      /in\s+([A-Za-z\s,]+?)(?:\s+(?:area|region|city))?(?:\s|$)/i,
      /(?:at|near|around)\s+([A-Za-z\s,]+?)(?:\s|$)/i,
      /(remote|hybrid|on-site|onsite)/i,
    ];

    for (const pattern of locationPatterns) {
      const match = query.match(pattern);
      if (match) {
        location = match[1].trim();
        break;
      }
    }

    // Check for job type
    if (/full[\s-]?time/i.test(query)) jobType = 'full-time';
    if (/part[\s-]?time/i.test(query)) jobType = 'part-time';
    if (/contract/i.test(query)) jobType = 'contract';
    if (/intern/i.test(query)) jobType = 'internship';

    // Extract job-related keywords
    const techKeywords = [
      'react', 'angular', 'vue', 'javascript', 'typescript', 'python', 'java',
      'node', 'backend', 'frontend', 'full stack', 'devops', 'cloud', 'aws',
      'data scientist', 'machine learning', 'ai', 'product manager', 'designer',
      'engineer', 'developer', 'architect', 'analyst', 'consultant', 'manager',
      'senior', 'junior', 'lead', 'principal', 'staff', 'head of',
    ];

    const queryLower = query.toLowerCase();
    for (const keyword of techKeywords) {
      if (queryLower.includes(keyword)) {
        keywords.push(keyword);
      }
    }

    // If no keywords found, use the entire query
    if (keywords.length === 0) {
      keywords.push(...query.split(/\s+/).filter(w => w.length > 2));
    }

    return { keywords, location, jobType };
  }

  /**
   * Generate search suggestions based on query and results
   */
  private generateSearchSuggestions(query: string, jobs: Job[]): string[] {
    const suggestions: string[] = [];

    if (jobs.length === 0) {
      suggestions.push('Try broader search terms');
      suggestions.push('Remove location filters');
      suggestions.push('Search for related job titles');
    } else if (jobs.length < 5) {
      suggestions.push('Expand your search area');
      suggestions.push('Consider related roles');
    }

    // Suggest based on common job titles in results
    const titles = [...new Set(jobs.slice(0, 5).map(j => j.title))];
    titles.forEach(title => {
      if (!query.toLowerCase().includes(title.toLowerCase().split(' ')[0])) {
        suggestions.push(`Try searching for "${title}"`);
      }
    });

    return suggestions.slice(0, 3);
  }

  /**
   * Extract minimum experience requirement from job description
   */
  private extractMinExperience(description: string): number | undefined {
    const patterns = [
      /(\d+)\+?\s*years?\s*(?:of\s*)?experience/i,
      /experience[:\s]*(\d+)\+?\s*years?/i,
      /minimum\s*(\d+)\s*years?/i,
    ];

    for (const pattern of patterns) {
      const match = description.match(pattern);
      if (match) {
        return parseInt(match[1]);
      }
    }

    return undefined;
  }
}
