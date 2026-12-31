/** Whom an answer to an email is for. */
export interface Answers {
  tenantId: string;
  /** The teammate, or in a conversation whoever wrote. */
  email: string;
  /** The first message of the conversation. */
  threadId?: string;
}

/** Everything below it in an answer is the email that was answered. */
export const ANSWER_LINE = 'Please write your answer above this line';

/** Where an answer belongs: `t` for a conversation, `u` for a teammate. */
export function readReference(headers: string): { kind: 't' | 'u'; id: string } | undefined {
  const found = [...headers.matchAll(/<work(?:era|eon)\.([tu])\.([0-9a-f-]{36})\./g)].at(-1);
  return found && { kind: found[1] as 't' | 'u', id: found[2] };
}
