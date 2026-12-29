import { AIResumeParserService } from '../src/candidates/ai-resume-parser.service';

const FULL = 'Hana Lindqvist\nhana@example.com\n\nExperience\nEngineer, Nordlys\nMarch 2021 - Present\n\nSkills\nReact, TypeScript';

describe('reading resumes with AI', () => {
  const chatJSON = jest.fn(async (..._: any[]) => ({ personalInfo: { firstName: 'Ai', email: 'ai@example.com' } }));
  const parser = () => new AIResumeParserService({ isEnabled: () => true, chatJSON } as any);
  beforeEach(() => chatJSON.mockClear());

  it('asks once per resume, and hands out separate copies', async () => {
    const service = parser();
    const [one, two] = await Promise.all([service.parseResumeWithAI(FULL), service.parseResumeWithAI(FULL)]);
    one.personalInfo.firstName = 'Changed';
    expect(two.personalInfo.firstName).toBe('Ai');
    expect(chatJSON).toHaveBeenCalledTimes(1);
    await service.parseResumeWithAI('Another resume');
    expect(chatJSON).toHaveBeenCalledTimes(2);
  });

  it('asks about a resume from a folder only when the rules miss something', async () => {
    const service = parser();
    expect((await service.parseQuickly(FULL)).personalInfo.firstName).toBe('Hana');
    expect((await service.parseResumeWithAI(FULL)).personalInfo.firstName).toBe('Hana');
    expect(chatJSON).not.toHaveBeenCalled();
    expect((await service.parseQuickly('Hana Lindqvist\nhana@example.com')).personalInfo.firstName).toBe('Ai');
  });
});
