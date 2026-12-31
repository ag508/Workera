/** The product's name wherever people read it. The backend has its own in backend/src/common/brand.ts. */
export const PRODUCT = 'Workeon';

/** The public address, for search engines and shared links. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/** Who runs it. The contact page, the legal pages and the footer all use this. */
export const COMPANY = {
  name: 'Kauzway Technologies Pvt Ltd',
  email: 'info@kauzway.com',
  phone: '+91 99110 06848',
  address: ['F-349, F Block, Sector 63', 'Noida, Uttar Pradesh 201301', 'India'],
  website: 'https://kauzway.com',
  linkedin: 'https://www.linkedin.com/company/kauzway-pvt-ltd/',
} as const;

export const COMPANY_LINE = `${COMPANY.name}, ${COMPANY.address.join(', ')}`;
