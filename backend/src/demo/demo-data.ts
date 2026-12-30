import { EmploymentType, JobStatus } from '../database/entities/job.entity';

/** Invented people and jobs. Addresses use example.com, which can never receive mail. */
export const TEAM = [
  { key: 'sarah', firstName: 'Sarah', lastName: 'Jenkins', role: 'recruiter', jobTitle: 'Senior Recruiter' },
  { key: 'mike', firstName: 'Mike', lastName: 'Ross', role: 'hiring_manager', jobTitle: 'Engineering Manager' },
  { key: 'elena', firstName: 'Elena', lastName: 'Petrova', role: 'hiring_manager', jobTitle: 'VP Engineering' },
  { key: 'priya', firstName: 'Priya', lastName: 'Nair', role: 'viewer', jobTitle: 'HR Business Partner', approvalRoles: ['HRBP'] },
  { key: 'omar', firstName: 'Omar', lastName: 'Haddad', role: 'viewer', jobTitle: 'Finance Partner', approvalRoles: ['FINANCE'] },
] as const;

export const JOBS = [
  {
    title: 'Senior Frontend Engineer',
    department: 'Engineering',
    location: 'Remote',
    workModel: 'remote',
    salaryMin: 150000,
    salaryMax: 180000,
    experienceMinYears: 5,
    skills: ['React', 'TypeScript', 'Next.js', 'CSS'],
    requirements: ['Five or more years building web interfaces', 'Experience leading a feature from idea to release'],
    description:
      'You will build the interface our customers spend their day in. The work covers our design system, performance, and new product areas from first sketch to release.',
  },
  {
    title: 'Product Designer',
    department: 'Design',
    location: 'New York, NY',
    workModel: 'hybrid',
    salaryMin: 130000,
    salaryMax: 160000,
    experienceMinYears: 4,
    skills: ['Figma', 'User Research', 'Prototyping', 'Design Systems'],
    requirements: ['A portfolio that shows how you reached your decisions'],
    description:
      'You will own the design of whole journeys: talk to customers, test ideas early, and work with engineers until the result is in use.',
  },
  {
    title: 'Backend Developer',
    department: 'Engineering',
    location: 'San Francisco, CA',
    workModel: 'hybrid',
    salaryMin: 140000,
    salaryMax: 170000,
    experienceMinYears: 4,
    skills: ['Node.js', 'PostgreSQL', 'AWS', 'Docker'],
    requirements: ['You have run a service in production and been on call for it'],
    description:
      'You will design and run the services behind the product: APIs, data models and the jobs that move information between them.',
  },
  {
    title: 'Product Manager',
    department: 'Product',
    location: 'Remote',
    workModel: 'remote',
    salaryMin: 160000,
    salaryMax: 190000,
    experienceMinYears: 5,
    skills: ['Product Management', 'Data Analysis', 'Agile', 'User Research'],
    requirements: ['Experience with business software'],
    description:
      'You will decide what we build next and why, and make sure it reaches customers in a form they can use.',
  },
  {
    title: 'DevOps Engineer',
    department: 'Engineering',
    location: 'Austin, TX',
    workModel: 'onsite',
    salaryMin: 130000,
    salaryMax: 160000,
    experienceMinYears: 3,
    skills: ['Kubernetes', 'Terraform', 'AWS', 'CI/CD'],
    requirements: ['Comfortable automating what others do by hand'],
    description:
      'You will keep our platform fast, secure and boring to operate, and make shipping a change a non-event for every team.',
  },
  {
    title: 'Marketing Specialist',
    department: 'Marketing',
    location: 'Remote',
    workModel: 'remote',
    salaryMin: 80000,
    salaryMax: 110000,
    experienceMinYears: 2,
    skills: ['Content Strategy', 'SEO', 'Analytics'],
    requirements: ['You write clearly and like to measure what works'],
    description: 'You will plan and write the campaigns that introduce us to new customers.',
  },
].map((job, i) => ({
  ...job,
  currency: 'USD',
  employmentType: EmploymentType.FULL_TIME,
  status: i === 5 ? JobStatus.DRAFT : JobStatus.POSTED,
}));

export const FIRST_NAMES =
  'Alice Bob Charlie Diana Evan Fiona George Helen Ivan Julia Kenji Leila Marco Nadia Oscar Paula Quentin Rosa Samir Tessa Umar Vera Wei Ximena Yusuf Zoe'.split(' ');
export const LAST_NAMES =
  'Smith Johnson Brown Prince Wright Garcia Lee Kim Novak Silva Tanaka Hassan Rossi Costa Lind Moreau Weber Diaz Khan Olsen Farah Blum Chen Ortiz Demir Hart'.split(' ');
export const CITIES = ['New York, NY', 'San Francisco, CA', 'Austin, TX', 'Seattle, WA', 'Chicago, IL', 'Boston, MA', 'Remote'];
export const OTHER_SKILLS = ['GraphQL', 'Python', 'Vue.js', 'Copywriting', 'SQL', 'Go', 'Accessibility', 'Leadership'];
export const SOURCES = ['careers', 'linkedin', 'indeed', 'referral', 'careers', 'linkedin', 'portal', 'recruiter'];

/** Where each applicant ended up, repeated over all of them. `!` marks a rejection after that stage. */
export const OUTCOMES = [
  'applied', 'screening', 'applied!', 'interview', 'screening!', 'hired', 'shortlisted', 'applied',
  'interview!', 'applied', 'offer', 'screening', 'applied!', 'interview', 'applied', 'shortlisted!',
];
