import { ConfigService } from '@nestjs/config';
export type EditorialCandidate = {
    id: string;
    title: string;
    url: string;
    sourceName: string;
    publishedAt: Date | null;
    description: string;
    category: string | null;
    score: number;
    scoreReason: string | null;
};
export type EditedItem = {
    id: string;
    section: 'NEW_LAUNCH' | 'FEATURE_UPDATE';
    summary: string;
    whyTryIt: string;
    score: number;
    scoreReason: string;
};
export declare class GroqEditorialService {
    private readonly config;
    private readonly logger;
    private client?;
    constructor(config: ConfigService);
    edit(candidates: EditorialCandidate[], maxItems: number): Promise<EditedItem[]>;
    private fallback;
    private safeText;
}
