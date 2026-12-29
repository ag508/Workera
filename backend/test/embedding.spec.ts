import axios from 'axios';
import { EmbeddingService } from '../src/ai/embedding.service';
import { NvidiaNimService } from '../src/ai/nvidia-nim.service';

const settings = (values: Record<string, string> = {}): any => ({ get: (key: string) => values[key] });
const CLOUDFLARE = { CLOUDFLARE_ACCOUNT_ID: 'account', CLOUDFLARE_API_TOKEN: 'token' };

function service(post: jest.Mock) {
  jest.spyOn(axios, 'create').mockReturnValue({ post } as any);
  return new EmbeddingService(settings(CLOUDFLARE), new NvidiaNimService(settings()));
}
const answer = (tokens: number, ...vectors: number[][]) => ({
  data: {
    result: {
      data: vectors.map((embedding, index) => ({ index, embedding })).reverse(),
      usage: { prompt_tokens: tokens },
    },
  },
});

describe('EmbeddingService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is off without any key', () => {
    expect(new EmbeddingService(settings(), new NvidiaNimService(settings())).isEnabled()).toBe(false);
  });

  it('tells Cloudflare what each text is for and keeps the order', async () => {
    const post = jest.fn().mockResolvedValue(answer(10, [1, 0], [0, 1]));
    await expect(service(post).embed(['nurse', 'cook'], 'passage')).resolves.toEqual([[1, 0], [0, 1]]);
    expect(post).toHaveBeenCalledWith('@cf/google/embeddinggemma-2', {
      input: ['title: none | text: nurse', 'title: none | text: cook'],
    });
  });

  it('stops before the free daily amount is used up', async () => {
    const post = jest.fn().mockResolvedValue(answer(58_000_000, [1]));
    const embedding = service(post);
    await embedding.embed(['first'], 'query');
    await expect(embedding.embed(['x'.repeat(10_000)], 'query')).resolves.toBeDefined();
    await expect(embedding.embed(['next'], 'query')).rejects.toThrow('free Cloudflare allowance');
    expect(post).toHaveBeenCalledTimes(2);
  });
});
