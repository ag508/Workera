/**
 * Every place a job can go, and how it gets there:
 * - `api`   Workeon posts, changes and removes it there.
 * - `page`  The search engine reads the job's own page.
 * - `feed`  The board fetches a list of jobs from Workeon by itself, a few times a day.
 * - `hand`  The board offers no way in for us. A person posts there; applications are
 *           collected from the mailbox the board sends them to.
 */
export type Via = 'api' | 'page' | 'feed' | 'hand';

export interface Board {
  id: string;
  name: string;
  via: Via;
  /** What the company has to do at the board before anything can appear there. */
  needs: 'nothing' | 'registration' | 'approval' | 'account';
  /** Where to do that: a page or an email address. */
  contact?: string;
  /** Addresses its emails come from, to recognize applications in a mailbox. */
  mail?: string[];
  /** Offered only to the companies named in this environment variable. */
  onlyFor?: string;
}

export const BOARDS: Board[] = [
  { id: 'google', name: 'Google for Jobs', via: 'page', needs: 'nothing', contact: 'https://search.google.com/search-console' },
  { id: 'telegram', name: 'Telegram channel', via: 'api', needs: 'account', contact: 'https://t.me/BotFather', onlyFor: 'TELEGRAM_FOR' },
  { id: 'adzuna', name: 'Adzuna', via: 'feed', needs: 'registration', contact: 'https://www.adzuna.co.uk/hire/contact/', mail: ['adzuna.com', 'adzuna.co.uk'] },
  { id: 'jooble', name: 'Jooble', via: 'feed', needs: 'registration', contact: 'https://jooblehelpcenter.freshdesk.com/en/support/tickets/new', mail: ['jooble.org'] },
  { id: 'talent', name: 'Talent.com', via: 'feed', needs: 'registration', contact: 'https://www.talent.com/integrations', mail: ['talent.com'] },
  { id: 'careerjet', name: 'Careerjet', via: 'feed', needs: 'registration', contact: 'https://www.careerjet.com/recruiter/ats', mail: ['careerjet.com'] },
  { id: 'linkedin', name: 'LinkedIn', via: 'feed', needs: 'approval', contact: 'mailto:LL-BD@linkedin.com', mail: ['linkedin.com'] },
  { id: 'indeed', name: 'Indeed', via: 'feed', needs: 'approval', contact: 'https://partners.indeed.com/?becomePartner', mail: ['indeed.com', 'indeedemail.com'] },
  { id: 'ziprecruiter', name: 'ZipRecruiter', via: 'feed', needs: 'approval', contact: 'mailto:atsintegrations@ziprecruiter.com', mail: ['ziprecruiter.com'] },
  { id: 'naukri', name: 'Naukri', via: 'hand', needs: 'account', contact: 'https://recruit.naukri.com', mail: ['naukri.com', 'infoedge.com'] },
  { id: 'foundit', name: 'foundit', via: 'hand', needs: 'account', contact: 'https://recruiter.foundit.in', mail: ['foundit.in', 'monsterindia.com'] },
  { id: 'shine', name: 'Shine', via: 'hand', needs: 'account', contact: 'https://recruiter.shine.com', mail: ['shine.com'] },
];

/** Whether a company, named by its address, may use a board. `all` offers it to everyone. */
export const isOffered = ({ onlyFor }: Board, company: string) => {
  if (!onlyFor) return true;
  const names = (process.env[onlyFor] || '').toLowerCase().split(',').map((name) => name.trim());
  return names.includes('all') || names.includes(company.toLowerCase());
};

export const boardById = (id: string) => BOARDS.find((b) => b.id === id);

/** The board an email came from, by its sender's domain. */
export const boardByMail = (address = '') => {
  const domain = address.split('@').pop().toLowerCase();
  return BOARDS.find((b) => b.mail?.some((d) => domain === d || domain.endsWith(`.${d}`)));
};
