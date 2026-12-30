import { notFound } from 'next/navigation';
import { ApiError } from './api/client';
import type { Job } from './api/types';
import { EMPLOYMENT, WORK_MODEL } from './labels';

/** Unknown companies and closed jobs are ordinary "not found" pages, not crashes. */
export async function orNotFound<R>(work: Promise<R>): Promise<R> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) notFound();
    throw error;
  }
}

export const jobFacts = (job: Job) =>
  [job.location, job.workModel && (WORK_MODEL[job.workModel.toLowerCase()] || job.workModel), job.employmentType && EMPLOYMENT[job.employmentType]].filter((fact, i, all) => fact && all.indexOf(fact) === i) as string[];

export const applyHref = (company: string, jobId: string, source?: string) =>
  `/careers/${company}/jobs/${jobId}/apply${source ? `?source=${encodeURIComponent(source)}` : ''}`;
