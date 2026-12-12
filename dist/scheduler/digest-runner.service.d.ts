import { PrismaService } from '../prisma/prisma.service';
import { CurationService } from '../curation/curation.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { DiscordPublisherService } from '../delivery/discord-publisher.service';
export declare class DigestRunnerService {
    private readonly prisma;
    private readonly curation;
    private readonly sources;
    private readonly publisher;
    private readonly logger;
    private running;
    constructor(prisma: PrismaService, curation: CurationService, sources: SourceAdaptersService, publisher: DiscordPublisherService);
    run(trigger: 'manual' | 'scheduled'): Promise<{
        status: string;
        reason: string;
        itemCount?: undefined;
    } | {
        status: string;
        itemCount: number;
        reason?: undefined;
    }>;
    private startOfTodayIST;
}
