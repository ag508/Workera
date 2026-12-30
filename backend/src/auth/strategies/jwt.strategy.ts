import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { DataSource } from 'typeorm';
import { User } from '../../database/entities/user.entity';
import { CandidateUser } from '../../database/entities/candidate-user.entity';
import { AuthUser } from '../decorators/current-user.decorator';

export interface JwtPayload {
  sub: string;
  email: string;
  tenantId: string;
  type: 'user' | 'candidate';
  role?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || 'workera-jwt-dev-secret',
    });
  }

  /** Reads the account each time, so deactivation and role changes apply at once. */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (!payload.sub || !payload.tenantId) {
      throw new UnauthorizedException('Invalid token payload');
    }
    const where = { id: payload.sub, tenantId: payload.tenantId };

    if (payload.type === 'candidate') {
      const candidate = await this.dataSource.getRepository(CandidateUser).findOneBy(where);
      if (!candidate) throw new UnauthorizedException('Account not found');
      return { userId: candidate.id, email: candidate.email, tenantId: candidate.tenantId, type: 'candidate', roles: [] };
    }

    const user = await this.dataSource.getRepository(User).findOneBy({ ...where, isActive: true });
    if (!user) throw new UnauthorizedException('Account not found or deactivated');
    return { userId: user.id, email: user.email, tenantId: user.tenantId, type: 'user', roles: [user.role] };
  }
}
