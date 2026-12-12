import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { SourcesModule } from './sources/sources.module';
import { CurationModule } from './curation/curation.module';
import { DeliveryModule } from './delivery/delivery.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    SourcesModule,
    CurationModule,
    DeliveryModule,
    SchedulerModule,
  ],
  controllers: [AdminController],
})
export class AppModule {}
