import { ConfigService } from '@nestjs/config';
import * as t from '../src/email/react-templates';
import { readUnsubscribe, unsubscribeUrl } from '../src/email/unsubscribe';
import { EmailService } from '../src/email/email.service';

const news = { candidateName: 'Nora', jobTitle: 'Payroll <b>Lead</b>', companyName: 'Acme', message: 'News.', trackingUrl: 'https://x.test/a' };

describe('emails', () => {
  it('say everything in the plain text too, with links', async () => {
    const { html, text } = await t.compose(
      t.applicationStatusUpdate({ ...news, status: 'Shortlisted', step: 3 }),
      { name: 'Acme' },
      { answerLine: 'Above this line', unsubscribeUrl: 'https://x.test/stop' },
    );
    expect(text).toMatch(/^Above this line\s+Acme\s/);
    expect(text).toMatch(/Position\s+Payroll <b>Lead<\/b>\s*\n\s*Company\s+Acme/);
    expect(text).toContain('https://x.test/a');
    expect(text).toContain('https://x.test/stop');
    expect(text).toContain('step 3 of 6');
    expect(html).toContain('Payroll &lt;b&gt;Lead');
  });

  it('show no progress once an application has ended', async () => {
    const { text } = await t.compose(t.applicationStatusUpdate({ ...news, status: 'Not selected' }), { name: 'Acme' });
    expect(text).not.toContain('step');
    expect(text).toMatch(/Status\s+Not selected/);
  });

  it('accept only our own unsubscribe links', () => {
    const token = new URL(unsubscribeUrl('c-1')).searchParams.get('token');
    expect(readUnsubscribe(token)).toBe('c-1');
    expect(readUnsubscribe(token.replace('c-1', 'c-2'))).toBeUndefined();
    expect(readUnsubscribe('')).toBeUndefined();
  });

  describe('sent with Resend', () => {
    const service = new EmailService(new ConfigService({ RESEND_API_KEY: 're_x', RESEND_FROM: 'no@acme.test', RESEND_FROM_NAME: 'Workeon' }), null);
    const send = jest.fn();
    (service as any).resend = { emails: { send } };
    const failed = (statusCode: number | null, name: string) => ({ data: null, error: { statusCode, name, message: 'x' } });
    const mail = { to: 'a@b.test', subject: 'x', html: 'x' };
    beforeEach(() => send.mockReset());

    it('tell a passing fault from a refusal', async () => {
      const outcome = async (statusCode: number | null, name: string) => {
        send.mockResolvedValueOnce(failed(statusCode, name));
        return (await service.sendOnce(mail, 'k')).later;
      };
      expect(await outcome(null, 'application_error')).toBe(true);
      expect(await outcome(500, 'internal_server_error')).toBe(true);
      expect(await outcome(429, 'daily_quota_exceeded')).toBe(true);
      // These are put right in the settings.
      expect(await outcome(403, 'validation_error')).toBe(true);
      expect(await outcome(422, 'invalid_from_address')).toBe(true);
      expect(await outcome(422, 'validation_error')).toBe(false);
      expect(send.mock.calls.every(([, options]) => options.idempotencyKey === 'k/no@acme.test')).toBe(true);
    });

    it('never reach made-up addresses', async () => {
      for (const to of ['demo@example.com', 'demo@workeon.example']) expect((await service.sendOnce({ ...mail, to }, 'k')).success).toBe(true);
      expect(send).not.toHaveBeenCalled();
    });

    it('name the company, which cannot change the address', async () => {
      send.mockResolvedValue({ data: { id: '1' }, error: null });
      await service.sendOnce({ ...mail, onBehalfOf: 'Acme" <ceo@bank.test>\r\nBcc: x' }, 'k');
      expect(send.mock.calls[0][0].from).toBe('Acme ceo bank.test Bcc x via Workeon <no@acme.test>');
    });
  });
});
