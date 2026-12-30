import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Candidate } from '../database/entities/candidate.entity';
import { Resume } from '../database/entities/resume.entity';
import { FilesService, ResumeFile } from '../files/files.service';
import { AIResumeParserService, ParsedResumeData } from '../candidates/ai-resume-parser.service';

const allSkills = ({ skills }: ParsedResumeData) => [
  ...new Set([...(skills?.technical || []), ...(skills?.tools || []), ...(skills?.soft || [])]),
];

/** Stores a resume against a candidate and reads structured data out of it. */
@Injectable()
export class ResumeIntakeService {
  constructor(
    @InjectRepository(Resume) private readonly resumes: Repository<Resume>,
    @InjectRepository(Candidate) private readonly candidates: Repository<Candidate>,
    private readonly files: FilesService,
    private readonly parser: AIResumeParserService,
  ) {}

  async attach(
    manager: EntityManager,
    candidate: Candidate,
    file: ResumeFile,
    candidateUserId?: string,
  ): Promise<Resume> {
    const stored = await this.files.store(manager, candidate.tenantId, file, candidateUserId);
    return manager.save(
      manager.create(Resume, {
        candidateId: candidate.id,
        fileUrl: `/files/${stored.id}`,
        rawText: file.text,
      }),
    );
  }

  async parse(resume: Resume): Promise<ParsedResumeData> {
    const parsed = await this.parser.parseResumeWithAI(resume.rawText);
    const skills = allSkills(parsed);
    await this.resumes.update(resume.id, {
      summary: parsed.summary,
      experience: (parsed.experience || []).map((e) => ({
        company: e.company,
        position: e.position,
        startDate: e.startDate,
        endDate: e.endDate,
        description: e.description,
      })),
      education: (parsed.education || []).map((e) => ({
        institution: e.institution,
        degree: e.degree,
        field: e.field,
        year: e.endYear,
      })),
      certifications: (parsed.certifications || []).map((c) => c.name),
      skills,
      isParsed: true,
    });

    const candidate = await this.candidates.findOneBy({ id: resume.candidateId });
    if (candidate) {
      const { personalInfo: info } = parsed;
      await this.candidates.update(candidate.id, {
        skills: [...new Set([...(candidate.skills || []), ...skills])],
        phone: candidate.phone || info.phone || null,
        location: candidate.location || info.location || null,
        linkedin: candidate.linkedin || info.linkedinUrl || null,
        github: candidate.github || info.githubUrl || null,
        portfolio: candidate.portfolio || info.portfolioUrl || null,
      });
    }
    return parsed;
  }
}
