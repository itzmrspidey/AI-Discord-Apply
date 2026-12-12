import { Module } from '@nestjs/common';
import { SourcesModule } from '../sources/sources.module';
import { CurationService } from './curation.service';
import { GroqEditorialService } from './groq-editorial.service';

@Module({
  imports: [SourcesModule],
  providers: [CurationService, GroqEditorialService],
  exports: [CurationService],
})
export class CurationModule {}
