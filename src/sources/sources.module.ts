import { Module } from '@nestjs/common';
import { SourceAdaptersService } from './source-adapters.service';

@Module({ providers: [SourceAdaptersService], exports: [SourceAdaptersService] })
export class SourcesModule {}
