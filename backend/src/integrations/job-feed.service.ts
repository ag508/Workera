import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Job, JobStatus } from '../database/entities/job.entity';
import { Tenant } from '../database/entities/tenant.entity';

const JOB_TYPES: Record<string, string> = {
  full_time: 'fulltime',
  part_time: 'parttime',
  contract: 'contract',
  intern: 'internship',
  temporary: 'temporary',
};

const element = (name: string, value: unknown) =>
  value ? `<${name}><![CDATA[${String(value).replace(/]]>/g, ']]]]><![CDATA[>')}]]></${name}>` : '';

/** Open jobs in the XML format that Indeed and most job aggregators import by URL. */
@Injectable()
export class JobFeedService {
  constructor(private readonly dataSource: DataSource) {}

  async xml(company: string, source = 'feed'): Promise<string> {
    const { manager } = this.dataSource;
    const tenant = await manager.findOneBy(Tenant, { domain: company, isActive: true });
    if (!tenant) throw new NotFoundException('Company not found');
    const name = tenant.settings?.brandName || tenant.name;
    const site = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/careers/${encodeURIComponent(company)}`;
    const jobs = await manager.find(Job, {
      where: { tenantId: tenant.id, status: JobStatus.POSTED },
      order: { postedAt: 'DESC' },
    });
    const items = jobs.map((job) =>
      [
        '<job>',
        element('title', job.title),
        element('date', (job.postedAt || job.createdAt).toUTCString()),
        element('referencenumber', job.id),
        element('url', `${site}/jobs/${job.id}?source=${encodeURIComponent(source)}`),
        element('company', name),
        element('city', job.location),
        element('description', job.description),
        element('salary', this.salary(job)),
        element('jobtype', JOB_TYPES[job.employmentType]),
        element('category', job.department),
        element('remotetype', /remote/i.test(job.workModel || '') && 'Fully remote'),
        '</job>',
      ].join(''),
    );
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<source>',
      element('publisher', name),
      element('publisherurl', site),
      `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
      ...items,
      '</source>',
    ].join('\n');
  }

  private salary({ salary, salaryMin, salaryMax, currency }: Job): string {
    if (salary) return salary;
    const range = [salaryMin, salaryMax].filter(Boolean).join(' - ');
    return range && `${range} ${currency || ''} per year`.replace(/ +/g, ' ');
  }
}
