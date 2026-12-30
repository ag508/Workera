/**
 * Lightweight smoke tests. No DB required — these verify the core pure logic
 * (JSON parsing in the AI wrapper) so regressions in
 * the LLM plumbing surface immediately without spinning up Postgres.
 */
import { NvidiaNimService } from '../src/ai/nvidia-nim.service';

function makeNim(): NvidiaNimService {
  // ConfigService is not strictly required for the pure methods; pass a stub.
  const stub: any = { get: (_k: string) => undefined };
  return new NvidiaNimService(stub);
}

describe('NvidiaNimService.parseJSON', () => {
  const nim = makeNim();

  it('parses plain JSON', () => {
    expect(nim.parseJSON('{"a":1}')).toEqual({ a: 1 });
  });

  it('strips ```json fences', () => {
    expect(nim.parseJSON('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('strips bare ``` fences', () => {
    expect(nim.parseJSON('```\n{"a":2}\n```')).toEqual({ a: 2 });
  });

  it('extracts a {...} block embedded in prose', () => {
    expect(nim.parseJSON('Here is the JSON: {"ok":true} thanks')).toEqual({ ok: true });
  });

  it('extracts array when object absent', () => {
    expect(nim.parseJSON('junk before [1,2,3] after')).toEqual([1, 2, 3]);
  });
});

describe('NvidiaNimService without a key', () => {
  it('refuses instead of inventing vectors', async () => {
    const nim = makeNim();
    expect(nim.isEnabled()).toBe(false);
    await expect(nim.embed(['react developer'], 'query')).rejects.toThrow('not configured');
  });
});
