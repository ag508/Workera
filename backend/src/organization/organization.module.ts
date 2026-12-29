import { Module } from '@nestjs/common';
import { CompanyController } from './company.controller';
import { ORGANIZATION_CONTROLLERS } from './organization.controller';
import { OrganizationService } from './organization.service';

@Module({
  controllers: [...ORGANIZATION_CONTROLLERS, CompanyController],
  providers: [OrganizationService],
  exports: [OrganizationService],
})
export class OrganizationModule {}
