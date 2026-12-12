import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { DigestRunnerService } from './digest-runner.service';

@Injectable()
export class DigestSchedulerService {
  private readonly logger = new Logger(DigestSchedulerService.name);
  constructor(private readonly config: ConfigService, private readonly runner: DigestRunnerService) {}

  @Cron(process.env.DAILY_DIGEST_CRON || '0 0 8 * * *', { timeZone: 'Asia/Kolkata' })
  async runDaily() {
    this.logger.log('Starting scheduled AI Daily run');
    try { await this.runner.run('scheduled'); }
    catch (error) { this.logger.error(`Scheduled digest failed: ${String(error)}`); }
  }
}
