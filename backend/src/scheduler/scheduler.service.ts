import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';

/**
 * Repeats background work while the server runs. Every server process runs every
 * task, so a task must claim its work in the database before acting on it.
 */
@Injectable()
export class SchedulerService implements OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private readonly timers: NodeJS.Timeout[] = [];

  every(minutes: number, name: string, task: () => Promise<unknown>): void {
    // Tests call the tasks directly, at the moment they choose.
    if (process.env.NODE_ENV === 'test') return;
    let running = false;
    const timer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        await task();
      } catch (error) {
        this.logger.error(`${name} failed: ${error.message}`);
      } finally {
        running = false;
      }
    }, minutes * 60000);
    this.timers.push(timer);
  }

  onModuleDestroy() {
    this.timers.forEach(clearInterval);
  }
}
