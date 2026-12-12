import { Module } from '@nestjs/common';
import { DigestRunnerService } from './digest-runner.service';
import { DigestSchedulerService } from './digest-scheduler.service';

@Module({ providers: [DigestRunnerService, DigestSchedulerService], exports: [DigestRunnerService] })
export class SchedulerModule {}
