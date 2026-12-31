import { PRODUCT } from '@/lib/company';

/**
 * The only place that talks to the backend. Pages use the functions in
 * `team.ts`, `portal.ts` and `site.ts`, which are typed and built on `request`.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

/** Recruiters and candidates have separate accounts and may be signed in side by side. */
export type Audience = 'team' | 'candidate';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const storageKey = (audience: Audience) => `workeon.${audience}`;

export const session = {
  token(audience: Audience): string | null {
    return typeof window === 'undefined' ? null : localStorage.getItem(storageKey(audience));
  },
  start(audience: Audience, token: string) {
    localStorage.setItem(storageKey(audience), token);
  },
  end(audience: Audience) {
    localStorage.removeItem(storageKey(audience));
  },
};

/** Tells the app that a session ran out, so it can show the sign-in page. */
export const SESSION_ENDED = 'workeon:session-ended';

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: object;
  as?: Audience;
}

function url(path: string, query: object = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  const search = params.toString();
  return API_URL + path + (search ? `?${search}` : '');
}

async function send(path: string, { method = 'GET', body, query, as }: Options): Promise<Response> {
  const token = as && session.token(as);
  let response: Response;
  try {
    response = await fetch(url(path, query), {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(`${PRODUCT} cannot be reached. Check your connection and try again.`, 0);
  }
  if (response.ok) return response;

  const problem = await response.json().catch(() => ({}));
  if (response.status === 401 && token) {
    session.end(as);
    window.dispatchEvent(new CustomEvent(SESSION_ENDED, { detail: as }));
  }
  const message = Array.isArray(problem.message) ? problem.message.join('. ') : problem.message;
  throw new ApiError(
    response.status === 429
      ? 'Too many attempts. Wait a minute and try again.'
      : response.status >= 500
        ? 'Something failed on our side. Try again in a moment.'
        : message || 'The request was not accepted.',
    response.status,
  );
}

/** Answers are either the value itself or `{ success, data }`; callers always get the value. */
export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const body = await full<{ data?: T }>(path, options);
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as T;
}

/** For lists, where the totals beside `data` matter. */
export async function full<T>(path: string, options: Options = {}): Promise<T> {
  const text = await (await send(path, options)).text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Files need the sign-in token, so a plain link would not work. */
export async function download(path: string, as: Audience, fallbackName: string) {
  const response = await send(path, { as });
  const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1];
  save(await response.blob(), name || fallbackName);
}

export function save(content: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(content);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export interface Upload {
  fileName: string;
  contentBase64: string;
}

export const MAX_FILE_MB = 10;

export function toUpload(file: File): Promise<Upload> {
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    return Promise.reject(new ApiError(`Choose a file smaller than ${MAX_FILE_MB} MB.`, 400));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({ fileName: file.name, contentBase64: String(reader.result).split(',')[1] });
    reader.onerror = () => reject(new ApiError('This file could not be read.', 400));
    reader.readAsDataURL(file);
  });
}
