import { createHash } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { NvidiaNimService } from '../ai/nvidia-nim.service';
import { readByRules, splitName } from './resume-rules';

const KNOWN_SKILLS = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'React', 'Node.js', 'Angular', 'Vue', 'SQL', 'MongoDB',
  'PostgreSQL', 'AWS', 'Docker', 'Kubernetes', 'Git', 'Machine Learning', 'DevOps', 'CI/CD', 'REST API',
  'GraphQL', 'HTML', 'CSS', 'C++', 'C#', 'Ruby', 'PHP', 'Swift', 'Kotlin', 'Django', 'Flask', 'TensorFlow',
  'PyTorch', 'Pandas', 'NumPy', 'Redis', 'Elasticsearch', 'Terraform', 'Next.js', 'Nest.js', 'Spring Boot',
  'FastAPI', 'Rust', 'Scala', 'MATLAB', 'Azure', 'GCP', 'Jenkins', 'GitHub Actions', 'Figma', 'Adobe XD',
  'Photoshop', 'Illustrator', 'Jira', 'Confluence', 'Scrum', 'Kanban', 'Microservices', 'gRPC', 'Excel',
  'Tableau', 'Power BI', 'Salesforce', 'SAP', 'SEO', 'Google Analytics',
];

/** What a job asks for, in the shape the scorer compares against. */
export const jobCriteria = (job: {
  skills?: string[];
  requirements?: string[];
  experienceMinYears?: number;
}) => ({
  skills: job.skills?.length ? job.skills : job.requirements || [],
  minExperience: job.experienceMinYears || undefined,
});

const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').trim()} `;
/** "React" matches "React Native", but "R" does not match "React". */
const sameSkill = (a: string, b: string) => words(a).includes(words(b)) || words(b).includes(words(a));

export interface ParsedResumeData {
  personalInfo: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    location: string;
    linkedinUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
    profilePictureUrl?: string;
  };
  summary: string;
  totalYearsOfExperience: number;
  experience: Array<{
    company: string;
    position: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    duration: string;
    location?: string;
    description: string;
    highlights: string[];
  }>;
  education: Array<{
    institution: string;
    degree: string;
    field: string;
    startYear: string;
    endYear: string;
    gpa?: string;
    honors?: string;
  }>;
  skills: {
    technical: string[];
    soft: string[];
    languages: string[];
    tools: string[];
  };
  certifications: Array<{
    name: string;
    issuer: string;
    date?: string;
    expirationDate?: string;
    credentialId?: string;
  }>;
  projects: Array<{
    name: string;
    description: string;
    technologies: string[];
    url?: string;
    startDate?: string;
    endDate?: string;
  }>;
  publications?: Array<{
    title: string;
    publication: string;
    date: string;
    url?: string;
  }>;
  awards?: Array<{
    name: string;
    issuer: string;
    date: string;
    description?: string;
  }>;
  volunteerExperience?: Array<{
    organization: string;
    role: string;
    startDate: string;
    endDate?: string;
    description: string;
  }>;
}

@Injectable()
export class AIResumeParserService {
  private readonly logger = new Logger(AIResumeParserService.name);

  constructor(private readonly nim: NvidiaNimService) {}

  /** By the text. A resume is needed several times in a row: to find the person, to store it, to compare it with the job. */
  private readonly known = new Map<string, { until: number; result: Promise<ParsedResumeData> }>();

  /** Uses AI when it is set up. Asks it only once per resume. */
  async parseResumeWithAI(resumeText: string): Promise<ParsedResumeData> {
    return this.remember(resumeText, () => this.askAI(resumeText));
  }

  /**
   * For many resumes at once: AI takes long and allows few questions a minute,
   * so it is only asked about a resume whose essentials the rules do not find.
   */
  async parseQuickly(resumeText: string): Promise<ParsedResumeData> {
    const read = this.parseByRules(resumeText);
    const { firstName, email } = read.personalInfo;
    const complete = firstName && email && read.skills.technical.length > 1 && read.experience.some((e) => e.position && e.startDate);
    return complete ? this.remember(resumeText, async () => read) : this.parseResumeWithAI(resumeText);
  }

  private async remember(text: string, read: () => Promise<ParsedResumeData>): Promise<ParsedResumeData> {
    const now = Date.now();
    for (const [key, { until }] of this.known) if (until < now || this.known.size > 50) this.known.delete(key);
    const key = createHash('sha256').update(text || '').digest('hex');
    const entry = this.known.get(key) || { until: now + 10 * 60000, result: read() };
    this.known.set(key, entry);
    // Everyone gets their own copy to change.
    return structuredClone(await entry.result);
  }

  private async askAI(resumeText: string): Promise<ParsedResumeData> {
    if (!this.nim.isEnabled()) {
      this.logger.warn('AI not configured, reading the resume by rules');
      return this.parseByRules(resumeText);
    }

    try {
      const parsed = await this.nim.chatJSON<any>(
        'You are an expert resume parser. Return ONLY valid JSON.',
        `Parse the following resume and return this exact JSON shape:
{
  "personalInfo": { "firstName": "", "lastName": "", "email": "", "phone": "", "location": "", "linkedinUrl": "", "githubUrl": "", "portfolioUrl": "" },
  "summary": "",
  "totalYearsOfExperience": 0,
  "experience": [{ "company": "", "position": "", "startDate": "YYYY-MM", "endDate": "YYYY-MM or Present", "isCurrent": false, "duration": "", "location": "", "description": "", "highlights": [] }],
  "education": [{ "institution": "", "degree": "", "field": "", "startYear": "", "endYear": "", "gpa": "", "honors": "" }],
  "skills": { "technical": [], "soft": [], "languages": [], "tools": [] },
  "certifications": [{ "name": "", "issuer": "", "date": "", "credentialId": "" }],
  "projects": [{ "name": "", "description": "", "technologies": [], "url": "" }]
}

Rules: normalize dates to YYYY-MM. isCurrent=true if endDate is "Present"/"Current"/empty. Compute totalYearsOfExperience from experience entries. Missing fields use empty string or empty array.

Resume:
${resumeText}`,
        { maxTokens: 8000 },
      );
      return this.validateAndEnhanceData(parsed);
    } catch (error) {
      this.logger.error(`AI parsing failed, reading by rules instead: ${(error as Error).message}`);
      return this.parseByRules(resumeText);
    }
  }

  /** Without AI, or when it fails. */
  private parseByRules(resumeText: string): ParsedResumeData {
    const read = readByRules(resumeText);
    // One-letter and everyday words such as R and Go count only in the resume's own list of skills.
    const text = words(resumeText.replace(/\.(?=\s|$)/g, ' '));
    const listed = new Set(read.skills.map((s) => s.toLowerCase()));
    const mentioned = KNOWN_SKILLS.filter((s) => !listed.has(s.toLowerCase()) && text.includes(words(s)));
    const linkedin = resumeText.match(/linkedin\.com\/in\/[\w-]+/i)?.[0];
    const github = resumeText.match(/github\.com\/[\w-]+/i)?.[0];
    return this.validateAndEnhanceData({
      personalInfo: {
        ...splitName(read.name),
        email: read.email || '',
        phone: read.phone || '',
        location: read.location || '',
        linkedinUrl: linkedin ? `https://${linkedin}` : '',
        githubUrl: github ? `https://${github}` : '',
      },
      summary: read.summary,
      totalYearsOfExperience: read.years,
      experience: read.experience.map((e) => ({ ...e, isCurrent: e.endDate === 'Present' })),
      education: read.education,
      skills: { technical: [...read.skills, ...mentioned] },
      certifications: read.certifications.map((name) => ({ name, issuer: '' })),
    });
  }

  /**
   * Validate and enhance parsed data
   */
  private validateAndEnhanceData(data: any): ParsedResumeData {
    const result = this.getEmptyResumeData();

    // Merge personal info
    if (data.personalInfo) {
      result.personalInfo = { ...result.personalInfo, ...data.personalInfo };
    }

    result.summary = data.summary || '';
    result.totalYearsOfExperience = data.totalYearsOfExperience || 0;

    // If total experience is 0, calculate from experience entries
    if (result.totalYearsOfExperience === 0 && data.experience?.length > 0) {
      result.totalYearsOfExperience = this.calculateTotalExperience(data.experience);
    }

    result.experience = (data.experience || []).map((exp: any) => ({
      company: exp.company || '',
      position: exp.position || '',
      startDate: exp.startDate || '',
      endDate: exp.endDate || '',
      isCurrent: exp.isCurrent || false,
      duration: exp.duration || this.calculateDuration(exp.startDate, exp.endDate),
      location: exp.location || '',
      description: exp.description || '',
      highlights: exp.highlights || [],
    }));

    result.education = (data.education || []).map((edu: any) => ({
      institution: edu.institution || '',
      degree: edu.degree || '',
      field: edu.field || '',
      startYear: edu.startYear || '',
      endYear: edu.endYear || '',
      gpa: edu.gpa || '',
      honors: edu.honors || '',
    }));

    result.skills = {
      technical: data.skills?.technical || [],
      soft: data.skills?.soft || [],
      languages: data.skills?.languages || [],
      tools: data.skills?.tools || [],
    };

    result.certifications = data.certifications || [];
    result.projects = data.projects || [];
    result.publications = data.publications || [];
    result.awards = data.awards || [];
    result.volunteerExperience = data.volunteerExperience || [];

    return result;
  }

  /**
   * Calculate total years of experience from work history
   */
  private calculateTotalExperience(experience: any[]): number {
    let totalMonths = 0;

    for (const job of experience) {
      const startDate = this.parseDate(job.startDate);
      const endDate = job.endDate && !['Present', 'Current', ''].includes(job.endDate)
        ? this.parseDate(job.endDate)
        : new Date();

      if (startDate && endDate) {
        const months = (endDate.getFullYear() - startDate.getFullYear()) * 12 +
                       (endDate.getMonth() - startDate.getMonth());
        totalMonths += Math.max(0, months);
      }
    }

    return Math.round(totalMonths / 12 * 10) / 10; // Round to 1 decimal place
  }

  /**
   * Calculate duration between two dates
   */
  private calculateDuration(startDate: string, endDate: string): string {
    const start = this.parseDate(startDate);
    const end = endDate && !['Present', 'Current', ''].includes(endDate)
      ? this.parseDate(endDate)
      : new Date();

    if (!start || !end) return '';

    const months = (end.getFullYear() - start.getFullYear()) * 12 +
                   (end.getMonth() - start.getMonth());

    const years = Math.floor(months / 12);
    const remainingMonths = months % 12;

    if (years === 0) {
      return `${remainingMonths} month${remainingMonths !== 1 ? 's' : ''}`;
    }

    if (remainingMonths === 0) {
      return `${years} year${years !== 1 ? 's' : ''}`;
    }

    return `${years} year${years !== 1 ? 's' : ''} ${remainingMonths} month${remainingMonths !== 1 ? 's' : ''}`;
  }

  /**
   * Parse date string to Date object
   */
  private parseDate(dateStr: string): Date | null {
    if (!dateStr) return null;

    // Try various formats
    const formats = [
      /^(\d{4})-(\d{2})(?:-\d{2})?$/, // YYYY-MM or YYYY-MM-DD
      /^(\d{2})\/(\d{4})$/, // MM/YYYY
      /^([A-Za-z]+)\s+(\d{4})$/, // Month YYYY
      /^(\d{4})$/, // Just year
    ];

    for (const format of formats) {
      const match = dateStr.match(format);
      if (match) {
        if (match.length === 2) {
          // Just year
          return new Date(parseInt(match[1]), 0);
        }

        let year: number, month: number;

        if (isNaN(parseInt(match[1]))) {
          // Month name format
          const monthNames = ['january', 'february', 'march', 'april', 'may', 'june',
                            'july', 'august', 'september', 'october', 'november', 'december'];
          month = monthNames.indexOf(match[1].toLowerCase());
          year = parseInt(match[2]);
        } else if (match[1].length === 4) {
          // YYYY-MM format
          year = parseInt(match[1]);
          month = parseInt(match[2]) - 1;
        } else {
          // MM/YYYY format
          month = parseInt(match[1]) - 1;
          year = parseInt(match[2]);
        }

        return new Date(year, month);
      }
    }

    // Try native Date parsing as fallback
    const parsed = new Date(dateStr);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  /**
   * Get empty resume data structure
   */
  private getEmptyResumeData(): ParsedResumeData {
    return {
      personalInfo: {
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        location: '',
        linkedinUrl: '',
        githubUrl: '',
        portfolioUrl: '',
      },
      summary: '',
      totalYearsOfExperience: 0,
      experience: [],
      education: [],
      skills: {
        technical: [],
        soft: [],
        languages: [],
        tools: [],
      },
      certifications: [],
      projects: [],
    };
  }

  /**
   * Calculate match score between resume and job requirements
   */
  async calculateJobMatchScore(
    resumeData: ParsedResumeData,
    jobRequirements: {
      skills: string[];
      minExperience?: number;
      education?: string[];
      certifications?: string[];
    },
  ): Promise<{
    score: number;
    breakdown: {
      skillsMatch: number;
      experienceMatch: number;
      educationMatch: number;
      certificationsMatch: number;
    };
    matchedSkills: string[];
    missingSkills: string[];
    recommendations: string[];
  }> {
    const allResumeSkills = [
      ...resumeData.skills.technical,
      ...resumeData.skills.soft,
      ...resumeData.skills.tools,
    ].map(s => s.toLowerCase());

    const requiredSkills = jobRequirements.skills;

    // Skills match
    const matchedSkills = requiredSkills.filter(skill =>
      allResumeSkills.some(resumeSkill => sameSkill(resumeSkill, skill.toLowerCase()))
    );
    const missingSkills = requiredSkills.filter(skill => !matchedSkills.includes(skill));
    const skillsMatch = requiredSkills.length > 0
      ? (matchedSkills.length / requiredSkills.length) * 100
      : 100;

    // Experience match
    let experienceMatch = 100;
    if (jobRequirements.minExperience) {
      if (resumeData.totalYearsOfExperience >= jobRequirements.minExperience) {
        experienceMatch = 100;
      } else if (resumeData.totalYearsOfExperience >= jobRequirements.minExperience * 0.7) {
        experienceMatch = 70;
      } else if (resumeData.totalYearsOfExperience >= jobRequirements.minExperience * 0.5) {
        experienceMatch = 50;
      } else {
        experienceMatch = 30;
      }
    }

    // Education match
    let educationMatch = 100;
    if (jobRequirements.education && jobRequirements.education.length > 0) {
      const candidateDegrees = resumeData.education.map(e =>
        `${e.degree} ${e.field}`.toLowerCase()
      );
      const hasRequiredEducation = jobRequirements.education.some(reqEdu =>
        candidateDegrees.some(candEdu => candEdu.includes(reqEdu.toLowerCase()))
      );
      educationMatch = hasRequiredEducation ? 100 : 50;
    }

    // Certifications match
    let certificationsMatch = 100;
    if (jobRequirements.certifications && jobRequirements.certifications.length > 0) {
      const candidateCerts = resumeData.certifications.map(c => c.name.toLowerCase());
      const matchedCerts = jobRequirements.certifications.filter(reqCert =>
        candidateCerts.some(candCert => candCert.includes(reqCert.toLowerCase()))
      );
      certificationsMatch = (matchedCerts.length / jobRequirements.certifications.length) * 100;
    }

    // Weigh only what the job asks for. Counting an absent requirement as met
    // would give everyone a high score.
    const parts = [
      { asked: requiredSkills.length > 0, value: skillsMatch, weight: 0.4 },
      { asked: !!jobRequirements.minExperience, value: experienceMatch, weight: 0.3 },
      { asked: !!jobRequirements.education?.length, value: educationMatch, weight: 0.2 },
      { asked: !!jobRequirements.certifications?.length, value: certificationsMatch, weight: 0.1 },
    ].filter((part) => part.asked);
    const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
    const score = totalWeight
      ? Math.round(parts.reduce((sum, part) => sum + part.value * part.weight, 0) / totalWeight)
      : 0;

    // Generate recommendations
    const recommendations: string[] = [];
    if (missingSkills.length > 0) {
      recommendations.push(`Consider gaining experience in: ${missingSkills.slice(0, 3).join(', ')}`);
    }
    if (experienceMatch < 70 && jobRequirements.minExperience) {
      recommendations.push(`Position requires ${jobRequirements.minExperience}+ years of experience`);
    }
    if (educationMatch < 100 && jobRequirements.education) {
      recommendations.push(`Preferred education: ${jobRequirements.education.join(' or ')}`);
    }

    return {
      score,
      breakdown: {
        skillsMatch: Math.round(skillsMatch),
        experienceMatch: Math.round(experienceMatch),
        educationMatch: Math.round(educationMatch),
        certificationsMatch: Math.round(certificationsMatch),
      },
      matchedSkills: matchedSkills.map(s => jobRequirements.skills.find(
        js => js.toLowerCase() === s
      ) || s),
      missingSkills: missingSkills.map(s => jobRequirements.skills.find(
        js => js.toLowerCase() === s
      ) || s),
      recommendations,
    };
  }
}
