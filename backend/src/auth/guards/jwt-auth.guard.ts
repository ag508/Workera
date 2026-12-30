import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { CANDIDATE_ONLY_KEY } from '../decorators/candidate-only.decorator';
import { AuthUser } from '../decorators/current-user.decorator';

const CANDIDATE_ID_FIELDS = ['candidateId', 'candidateUserId'];

/**
 * Global authentication guard.
 *
 * Besides checking the token it decides whose data the request may touch: the
 * tenant (and, for candidates, the candidate id) always come from the token and
 * overwrite whatever the client sent. Handlers can therefore keep reading
 * `tenantId` from the query or body without trusting the caller.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;

    const targets = [context.getHandler(), context.getClass()];
    const request = context.switchToHttp().getRequest();

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      await this.identifyOptionalCandidate(context, request);
      return true;
    }

    await super.canActivate(context);
    const user: AuthUser = request.user;

    const candidateOnly = !!this.reflector.getAllAndOverride<boolean>(CANDIDATE_ONLY_KEY, targets);
    if (candidateOnly !== (user.type === 'candidate')) {
      throw new ForbiddenException('Your account cannot use this endpoint');
    }

    this.overwrite(request, ['tenantId'], user.tenantId);
    if (user.type === 'candidate') {
      this.overwrite(request, CANDIDATE_ID_FIELDS, user.userId);
    }
    return true;
  }

  handleRequest(err: any, user: any) {
    if (err || !user) {
      throw err || new UnauthorizedException('Authentication required');
    }
    return user;
  }

  /** Public routes may personalise for a signed-in candidate, but never on a claimed id. */
  private async identifyOptionalCandidate(context: ExecutionContext, request: any) {
    let candidateId: string | undefined;
    if (request.headers.authorization) {
      try {
        await super.canActivate(context);
        if (request.user?.type === 'candidate') candidateId = request.user.userId;
      } catch {
        // A stale token must not block a public page.
      }
    }
    this.overwrite(request, CANDIDATE_ID_FIELDS, candidateId);
  }

  private overwrite(request: any, fields: string[], value: string | undefined) {
    // Express reads the query from the address again on every access, which would undo the change.
    Object.defineProperty(request, 'query', { value: { ...request.query }, writable: true, configurable: true, enumerable: true });
    const containers = [request.query, request.body].filter(
      (c) => c && typeof c === 'object' && !Array.isArray(c),
    );
    for (const container of containers) {
      for (const field of fields) {
        if (value === undefined) delete container[field];
        else container[field] = value;
      }
    }
  }
}
