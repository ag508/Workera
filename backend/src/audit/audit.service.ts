import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, LessThan, Between, Repository } from 'typeorm';
import { AuditAction, AuditLog } from '../database/entities/audit-log.entity';

export interface AuditFilters {
  action?: AuditAction;
  entityType?: string;
  entityId?: string;
  userId?: string;
  from?: Date;
  to?: Date;
  page?: number;
  limit?: number;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectRepository(AuditLog) private readonly logs: Repository<AuditLog>) {}

  /** The change has already happened, so a failure here is reported but not passed on. */
  async record(entry: Partial<AuditLog>): Promise<void> {
    try {
      await this.logs.save(this.logs.create(entry));
    } catch (error) {
      this.logger.error(`Audit entry lost (${entry.action} ${entry.entityType}): ${error.message}`);
    }
  }

  async list(tenantId: string, { page = 1, limit = 50, from, to, ...match }: AuditFilters) {
    const where: FindOptionsWhere<AuditLog> = { tenantId };
    for (const [key, value] of Object.entries(match)) if (value) (where as any)[key] = value;
    if (from || to) where.createdAt = Between(from || new Date(0), to || new Date());
    const [data, total] = await this.logs.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });
    return { data, total, page, limit };
  }

  /** Deletions, exports and sign-ins are kept whatever their age. */
  async purge(tenantId: string, retentionDays: number): Promise<number> {
    const { affected } = await this.logs.delete({
      tenantId,
      isSensitive: false,
      createdAt: LessThan(new Date(Date.now() - retentionDays * 86400000)),
    });
    return affected || 0;
  }
}
