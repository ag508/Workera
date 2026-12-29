import { Controller, Delete, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { CandidateOnly } from '../auth/decorators/candidate-only.decorator';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { GDPRService } from './gdpr.service';

@Controller('gdpr')
export class GDPRController {
  constructor(private readonly gdpr: GDPRService) {}

  // ---- Candidates, about themselves ------------------------------------------------

  @CandidateOnly()
  @Get('me/export')
  async exportMine(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.gdpr.exportAccount(user.userId) };
  }

  @CandidateOnly()
  @Delete('me')
  async eraseMine(@CurrentUser() user: AuthUser) {
    await this.gdpr.eraseAccount(user.userId);
    return { success: true };
  }

  // ---- Admins, on request of a candidate ----------------------------------------------

  @Roles(UserRole.ADMIN)
  @Get('candidates/:id/export')
  async export(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.gdpr.exportCandidate(id, user.tenantId) };
  }

  @Roles(UserRole.ADMIN)
  @Delete('candidates/:id')
  async erase(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.gdpr.eraseCandidate(id, user.tenantId);
    return { success: true };
  }

  @Roles(UserRole.ADMIN)
  @Get('retention-report')
  async retention(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.gdpr.retentionReport(user.tenantId) };
  }
}
