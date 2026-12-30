import { Body, Controller, Get, Put } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { Tenant } from '../database/entities/tenant.entity';

export class CompanyDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;
  @IsOptional() @IsString() @MaxLength(200) tagline?: string;
  @Transform(({ value }) => value || undefined)
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string;
}

/** What candidates see on the careers page, and the address of that page. */
@Controller('company')
export class CompanyController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  async get(@CurrentUser() { tenantId }: AuthUser) {
    const { id, domain, name, settings } = await this.dataSource.manager.findOneByOrFail(Tenant, {
      id: tenantId,
    });
    const data = {
      id,
      slug: domain,
      name: settings?.brandName || name,
      tagline: settings?.brandTagline || null,
      logoUrl: settings?.brandLogoUrl || null,
    };
    return { success: true, data };
  }

  @Roles(UserRole.ADMIN)
  @Put()
  async update(@CurrentUser() user: AuthUser, @Body() { name, tagline, logoUrl }: CompanyDto) {
    await this.dataSource.transaction(async (manager) => {
      const tenant = await manager.findOneOrFail(Tenant, {
        where: { id: user.tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      const settings = { ...tenant.settings, brandName: name, brandTagline: tagline, brandLogoUrl: logoUrl };
      await manager.update(Tenant, tenant.id, { name, settings: settings as any });
    });
    return this.get(user);
  }
}
