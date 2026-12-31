import { answerText } from '../src/job-boards/answer-text';
import { ANSWER_LINE, readReference } from '../src/email/answers';

describe('answers by email', () => {
  it.each([
    ['Gmail', 'Yes, March works.\n\nBest\nHana\n\nOn Tue, Dec 29, 2026 at 7:10 PM Workeon <no@x.test>\nwrote:\n\n> Please write\n> Hello'],
    ['Outlook', 'Yes, March works.\n\nBest\nHana\n\n________________________________\nFrom: Workeon <no@x.test>\nSent: Tuesday\nTo: Hana\n\nHello'],
    ['Outlook without a line', 'Yes, March works.\n\nBest\nHana\n\nFrom: Workeon <no@x.test>\nSent: Tuesday, December 29\nSubject: x\n\nHello'],
    ['a drawn line', `Yes, March works.\n\nBest\nHana\n\n${'-'.repeat(80)}\n\nFrom: Workeon\nHello`],
    ['German', 'Yes, March works.\n\nBest\nHana\n\nAm 29.12.2026 um 19:10 schrieb Workeon:\n> Hallo'],
    ['our own line', `Yes, March works.\n\nBest\nHana\n\n${ANSWER_LINE}\n\nHi Hana, Demo wrote to you.`],
    ['a phone', 'Yes, March works.\n\nBest\nHana\n\nSent from my iPhone\n\nOn 29 Dec 2026, at 19:10, Workeon <no@x.test> wrote:\n\n> Hello'],
    ['a signature', 'Yes, March works.\n\nBest\nHana\n\n-- \nHana Lindqvist\n+46 70'],
  ])('keeps only what was written: %s', (_, mail) => expect(answerText(mail)).toBe('Yes, March works.\n\nBest\nHana'));

  it('keeps an answer below the quote, and ordinary sentences', () => {
    expect(answerText('On 29 Dec 2026 Workeon <no@x.test> wrote:\n> Can you start?\n\nYes I can.')).toBe('Yes I can.');
    expect(answerText('On Monday I am free:\nfrom 9 to 11.\nFrom: here it is easy.')).toBe('On Monday I am free:\nfrom 9 to 11.\nFrom: here it is easy.');
    expect(answerText('')).toBe('');
  });

  it('finds the email that was answered last, also one sent under the old name Workera', () => {
    const [a, b] = ['1', '2'].map((d) => `${d.repeat(8)}-${d.repeat(4)}-${d.repeat(4)}-${d.repeat(4)}-${d.repeat(12)}`);
    expect(readReference(`<x@y> <workera.t.${a}.0@workera> <workeon.u.${b}.17.ab@acme.test>`)).toEqual({ kind: 'u', id: b });
    expect(readReference('<x@y>')).toBeUndefined();
  });
});
