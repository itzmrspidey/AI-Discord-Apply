import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { EditedItem, GroqEditorialService } from './groq-editorial.service';
export declare class CurationService {
    private readonly config;
    private readonly prisma;
    private readonly sources;
    private readonly editorial;
    private readonly logger;
    constructor(config: ConfigService, prisma: PrismaService, sources: SourceAdaptersService, editorial: GroqEditorialService);
    curate(): Promise<EditedItem[]>;
    private score;
    private hash;
}
