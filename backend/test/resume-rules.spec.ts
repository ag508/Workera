import { readByRules } from '../src/candidates/resume-rules';

describe('reading a resume without AI', () => {
  it('reads a resume with headings', () => {
    const read = readByRules(`Hana Lindqvist
Senior Frontend Engineer
Stockholm, Sweden | hana.lindqvist@example.com | +46 70 555 0142
Summary
Builds things people like.
Experience
Lead Frontend Engineer, Nordlys Travel
March 2021 - Present
Rebuilt the booking flow.
Engineer at Papier Studio (06/2018 – 02/2021)
Education
MSc Computer Science, Example University, 2018
Skills
React, TypeScript, Go`);
    expect(read).toMatchObject({
      name: 'Hana Lindqvist',
      email: 'hana.lindqvist@example.com',
      phone: '+46 70 555 0142',
      location: 'Stockholm, Sweden',
      summary: 'Builds things people like.',
      skills: ['React', 'TypeScript', 'Go'],
      education: [{ degree: 'MSc Computer Science', institution: 'Example University', endYear: '2018' }],
    });
    expect(read.experience).toEqual([
      { position: 'Lead Frontend Engineer', company: 'Nordlys Travel', startDate: '2021-03', endDate: 'Present', description: 'Rebuilt the booking flow.' },
      { position: 'Engineer', company: 'Papier Studio', startDate: '2018-06', endDate: '2021-02', description: '' },
    ]);
  });

  it('finds the name after a side column, and tidies capitals', () => {
    const read = readByRules('Contact\nNew York, NY\nsam.petro@example.com\nSkills\nAWS\nPython\nSAM PETRO\nSite Reliability Engineer\n7 years of experience.');
    expect(read).toMatchObject({ name: 'Sam Petro', location: 'New York, NY', skills: ['AWS', 'Python'], years: 7 });
  });

  it('leaves out what is not there', () => {
    expect(readByRules('Product Designer\nCambridge, MA 02138')).toMatchObject({ name: undefined, email: undefined, experience: [], education: [] });
    expect(readByRules('')).toMatchObject({ skills: [], years: 0 });
  });
});
