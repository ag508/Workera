import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';

it('replaces a claimed company in the query, although Express reads the query anew each time', () => {
  class Request {
    body: any = { tenantId: 'theirs' };
    get query() {
      return { tenantId: 'theirs', page: '2' };
    }
  }
  const request = new Request();
  (new JwtAuthGuard(new Reflector()) as any).overwrite(request, ['tenantId'], 'mine');
  expect(request.query).toEqual({ tenantId: 'mine', page: '2' });
  expect(request.body).toEqual({ tenantId: 'mine' });
});
