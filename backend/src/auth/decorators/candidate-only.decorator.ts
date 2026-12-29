import { SetMetadata } from '@nestjs/common';

export const CANDIDATE_ONLY_KEY = 'candidateOnly';

/**
 * Marks a candidate-portal endpoint. Without it, routes accept recruiter-side
 * users only, so a new route is never exposed to candidates by accident.
 */
export const CandidateOnly = () => SetMetadata(CANDIDATE_ONLY_KEY, true);
