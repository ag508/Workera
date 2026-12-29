import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RequisitionAuditLog } from '../database/entities/requisitions';
import { BudgetService } from './budget.service';
import { HeadcountService } from './headcount.service';
import { RequisitionAuditService } from './requisition-audit.service';

/** The part of requisitions that jobs and applications use; it depends on neither. */
@Module({
  imports: [TypeOrmModule.forFeature([RequisitionAuditLog])],
  providers: [BudgetService, HeadcountService, RequisitionAuditService],
  exports: [BudgetService, HeadcountService, RequisitionAuditService],
})
export class HeadcountModule {}
