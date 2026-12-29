import { Controller, ForbiddenException, Post } from '@nestjs/common';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { DemoService } from './demo.service';

/** Adds the demo company. It never deletes data, and it is off in production. */
@Controller('seed')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Roles(UserRole.ADMIN)
  @Post()
  seed() {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Seeding is disabled in production');
    }
    return this.demo.seed();
  }
}
