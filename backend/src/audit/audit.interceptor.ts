import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { mergeMap, Observable } from 'rxjs';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { AuditAction } from '../database/entities/audit-log.entity';
import { AuditService } from './audit.service';

const ACTIONS: Record<string, AuditAction> = {
  POST: AuditAction.CREATE,
  PUT: AuditAction.UPDATE,
  PATCH: AuditAction.UPDATE,
  DELETE: AuditAction.DELETE,
};
/** Reading these gives out personal data, so it is recorded like a change. */
const SENSITIVE_READS = /^(gdpr\/.*export|files\/:id|candidates\/bulk\/export)/;
const SIGN_INS = /^users\/(login|otp\/verify-(login|register))$/;
/** Posts that only ask a question, and personal housekeeping such as marking as read. */
const NOT_A_CHANGE = /^(notifications|messages\/.*(read|star|archive)|search|.*\/(search|ai-search|audience|analyze)$|ai\/|.*tutorial)/;

/**
 * Records every change a teammate makes, for all current and future routes.
 * Only the names of the submitted fields are stored, never their values, so the
 * log cannot leak passwords or outlive an erased candidate's data.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest();
    const route = String(request.route?.path || '').replace(/^\//, '');
    const signIn = SIGN_INS.test(route);
    const reveals = SENSITIVE_READS.test(route);
    if (!signIn && !reveals && (request.method === 'GET' || NOT_A_CHANGE.test(route))) {
      return next.handle();
    }
    return next.handle().pipe(
      // Saved before the answer goes out, so a restart cannot lose it.
      mergeMap(async (response: any) => {
        const user: AuthUser | undefined = signIn
          ? response?.user && { ...response.user, userId: response.user.id, type: 'user' }
          : request.user;
        if (user?.type !== 'user') return response;
        const [entityType] = route.split('/').filter((part) => part !== 'organization');
        const action = signIn
          ? AuditAction.LOGIN
          : reveals
            ? AuditAction.EXPORT
            : // `POST /campaigns/:id/send` changes something that exists.
              request.params.id && request.method === 'POST'
              ? AuditAction.UPDATE
              : ACTIONS[request.method];
        await this.audit.record({
          tenantId: user.tenantId,
          userId: user.userId,
          userEmail: user.email,
          action,
          entityType,
          entityId: request.params.id || response?.data?.id || response?.id || user.userId,
          metadata: {
            ipAddress: request.ip,
            userAgent: request.headers['user-agent'],
            changes: signIn ? [] : Object.keys(request.body || {}).filter((key) => key !== 'tenantId'),
          },
          description: `${request.method} ${route}`,
          isSensitive: signIn || reveals || request.method === 'DELETE',
        });
        return response;
      }),
    );
  }
}
