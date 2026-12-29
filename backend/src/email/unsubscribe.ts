import { createHmac, timingSafeEqual } from 'crypto';

/** Signed, so nobody can unsubscribe others by guessing ids. It works for as long as the email exists. */
const token = (candidateId: string): string => {
  const signature = createHmac('sha256', process.env.JWT_SECRET || '')
    .update(`unsubscribe:${candidateId}`)
    .digest('base64url');
  return `${candidateId}.${signature}`;
};

export const unsubscribeUrl = (candidateId: string) =>
  `${process.env.FRONTEND_URL || 'http://localhost:3000'}/unsubscribe?token=${token(candidateId)}`;

/** The candidate a link was made for, or nothing when it was not made by us. */
export function readUnsubscribe(given: string): string | undefined {
  const [candidateId] = given.split('.');
  const [a, b] = [Buffer.from(token(candidateId)), Buffer.from(given)];
  return a.length === b.length && timingSafeEqual(a, b) ? candidateId : undefined;
}
