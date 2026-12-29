import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** Who is calling, as proven by their token. Never build this from request input. */
export interface AuthUser {
  userId: string;
  email: string;
  tenantId: string;
  type: 'user' | 'candidate';
  roles: string[];
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
