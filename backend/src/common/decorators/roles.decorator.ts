import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../database/entities/user.entity';

export { UserRole };

export const ROLES_KEY = 'roles';

/** Restrict an endpoint (or controller) to recruiter-side users holding one of these roles. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/** Open to every teammate, including viewers: own account, inbox, searches, assigned approvals. */
export const AnyRole = () => Roles(...Object.values(UserRole));
