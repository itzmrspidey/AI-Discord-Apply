import { ConfigService } from '@nestjs/config';
import { EditedItem } from '../curation/groq-editorial.service';
export declare class DiscordPublisherService {
    private readonly config;
    private readonly logger;
    constructor(config: ConfigService);
    format(items: EditedItem[], lookup: Map<string, {
        title: string;
        url: string;
        sourceName: string;
        publishedAt: Date | null;
    }>): string;
    publish(content: string): Promise<void>;
    private chunk;
}
