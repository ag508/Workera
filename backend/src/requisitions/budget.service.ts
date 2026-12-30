import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  BudgetReservation,
  CostCenter,
  JobRequisition,
  RequisitionStatus,
} from '../database/entities/requisitions';

const HELD = ['RESERVED', 'PARTIALLY_USED'];

/**
 * Money held for requisitions. A submitted requisition reserves the top of its
 * salary range for every opening; each hire turns one share into spent budget and
 * whatever is left goes back when the requisition ends.
 *
 * Every change takes the caller's transaction, so budget and status never disagree.
 */
@Injectable()
export class BudgetService {
  constructor(private readonly dataSource: DataSource) {}

  async reserve(manager: EntityManager, requisition: JobRequisition, userId: string): Promise<void> {
    const { costCenterId, headcount, salaryMax, currency } = requisition;
    const amount = salaryMax * headcount;
    const center = await this.lock(manager, costCenterId);
    if (!center.isActive) throw new BadRequestException(`Cost center ${center.name} is inactive`);
    const available = center.budgetAmount - center.usedAmount - center.reservedAmount;
    if (available < amount) {
      throw new BadRequestException(
        `Not enough budget in ${center.name}: ${amount} ${currency} needed, ${available} available`,
      );
    }
    await manager.update(CostCenter, costCenterId, { reservedAmount: center.reservedAmount + amount });
    await manager.save(
      manager.create(BudgetReservation, {
        tenantId: requisition.tenantId,
        requisitionId: requisition.id,
        costCenterId,
        amount,
        currency,
        headcount,
        salaryPerHead: salaryMax,
        createdBy: userId,
        reservedAt: new Date(),
      }),
    );
    await manager.update(JobRequisition, requisition.id, { budgetReserved: amount });
  }

  /** Records hires (positive) or undone hires (negative). */
  async spend(manager: EntityManager, requisition: JobRequisition, hires: number): Promise<void> {
    const reservation = await manager.findOne(BudgetReservation, {
      where: { requisitionId: requisition.id, status: In([...HELD, 'FULLY_USED', 'RELEASED']) },
      order: { reservedAt: 'DESC' },
    });
    if (!reservation) return;
    const amount = reservation.salaryPerHead * hires;
    const filled = requisition.headcountFilled + hires;
    const center = await this.lock(manager, reservation.costCenterId);
    if (reservation.status === 'RELEASED') {
      // The requisition already ended: an undone hire frees the money for good.
      await manager.update(CostCenter, center.id, { usedAmount: center.usedAmount + amount });
      return;
    }
    await manager.update(CostCenter, center.id, {
      reservedAmount: center.reservedAmount - amount,
      usedAmount: center.usedAmount + amount,
    });
    await manager.update(BudgetReservation, reservation.id, {
      status: filled >= reservation.headcount ? 'FULLY_USED' : filled > 0 ? 'PARTIALLY_USED' : 'RESERVED',
      confirmedAt: filled > 0 ? new Date() : null,
    });
    await manager.update(JobRequisition, requisition.id, {
      budgetReserved: requisition.budgetReserved - amount,
    });
  }

  /** Gives back what has not been spent. */
  async release(manager: EntityManager, requisition: JobRequisition, reason: string): Promise<void> {
    const reservation = await manager.findOneBy(BudgetReservation, {
      requisitionId: requisition.id,
      status: In(HELD),
    });
    if (!reservation) return;
    const left = reservation.salaryPerHead * (reservation.headcount - requisition.headcountFilled);
    const center = await this.lock(manager, reservation.costCenterId);
    await manager.update(CostCenter, center.id, { reservedAmount: center.reservedAmount - left });
    await manager.update(BudgetReservation, reservation.id, {
      status: 'RELEASED',
      releasedAt: new Date(),
      releasedReason: reason,
    });
    await manager.update(JobRequisition, requisition.id, { budgetReserved: 0 });
  }

  /** Budget against commitments per cost center, with the requisitions holding money. */
  async overview(tenantId: string) {
    const { manager } = this.dataSource;
    const [centers, holding] = await Promise.all([
      manager.find(CostCenter, { where: { tenantId }, order: { name: 'ASC' } }),
      manager.find(JobRequisition, {
        where: {
          tenantId,
          status: In([
            RequisitionStatus.PENDING_APPROVAL,
            RequisitionStatus.APPROVED,
            RequisitionStatus.POSTED,
            RequisitionStatus.ACTIVE_HIRING,
            RequisitionStatus.ON_HOLD,
          ]),
        },
        order: { submittedAt: 'DESC' },
      }),
    ]);
    const costCenters = centers.map((center) => {
      const { budgetAmount: total, usedAmount: used, reservedAmount: reserved } = center;
      return {
        id: center.id,
        code: center.code,
        name: center.name,
        currency: center.currency,
        fiscalYear: center.fiscalYear,
        isActive: center.isActive,
        total,
        used,
        reserved,
        available: total - used - reserved,
        utilization: total > 0 ? Math.round(((used + reserved) / total) * 100) : 0,
        requisitions: holding
          .filter((r) => r.costCenterId === center.id)
          .map((r) => ({
            id: r.id,
            requisitionNumber: r.requisitionNumber,
            jobTitle: r.jobTitle,
            status: r.status,
            headcount: r.headcount,
            headcountFilled: r.headcountFilled,
            reserved: r.budgetReserved,
          })),
      };
    });
    // Amounts in different currencies cannot be added up.
    const totals = [...new Set(costCenters.map((c) => c.currency))].map((currency) => {
      const same = costCenters.filter((c) => c.currency === currency);
      const sum = (key: 'total' | 'used' | 'reserved' | 'available') =>
        same.reduce((all, c) => all + c[key], 0);
      return {
        currency,
        total: sum('total'),
        used: sum('used'),
        reserved: sum('reserved'),
        available: sum('available'),
      };
    });
    return { totals, costCenters };
  }

  private lock(manager: EntityManager, id: string): Promise<CostCenter> {
    return manager.findOneOrFail(CostCenter, { where: { id }, lock: { mode: 'pessimistic_write' } });
  }
}
