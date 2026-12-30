import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, UserRole } from '../../common/decorators/roles.decorator';

/**
 * Role-based access control guard
 *
 * @Roles() restricts a route to the roles it lists. Without it any signed-in
 * teammate may call the route, except that viewers can only read. Routes a
 * viewer may use to change something are marked @AnyRole().
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const { user, method } = context.switchToHttp().getRequest();

    if (!requiredRoles || requiredRoles.length === 0) {
      if (method !== 'GET' && user?.roles?.includes(UserRole.VIEWER)) {
        throw new ForbiddenException('Your role can view but not make changes');
      }
      return true;
    }

    if (!user || !user.roles) {
      throw new ForbiddenException('Access denied: No roles assigned');
    }

    const hasRole = requiredRoles.some((role) => user.roles.includes(role));

    if (!hasRole) {
      throw new ForbiddenException('Access denied: Insufficient permissions');
    }

    return true;
  }
}
