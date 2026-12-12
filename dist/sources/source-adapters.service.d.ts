import { ConfigService } from '@nestjs/config';
export type Candidate = {
    title: string;
    url: string;
    canonicalUrl: string;
    sourceName: string;
    sourceDomain: string;
    sourceType: 'RSS' | 'GITHUB_RELEASE';
    publishedAt: Date | null;
    description: string;
    category: string;
    isOfficialSource: boolean;
};
export declare class SourceAdaptersService {
    private readonly config;
    private readonly logger;
    private readonly parser;
    constructor(config: ConfigService);
    collect(): Promise<Candidate[]>;
    private parseFeeds;
    private collectRss;
    private collectGithubReleases;
    canonicalize(raw: string): string;
    private stripHtml;
}
