import { ConfigService } from '@nestjs/config';
import { DigestRunnerService } from './scheduler/digest-runner.service';
import { PrismaService } from './prisma/prisma.service';
export declare class AdminController {
    private readonly config;
    private readonly runner;
    private readonly prisma;
    constructor(config: ConfigService, runner: DigestRunnerService, prisma: PrismaService);
    health(): {
        status: string;
        service: string;
    };
    run(token?: string): Promise<{
        status: string;
        reason: string;
        itemCount?: undefined;
    } | {
        status: string;
        itemCount: number;
        reason?: undefined;
    }>;
    recent(token?: string): Promise<({
        items: ({
            newsItem: {
                id: string;
                url: string;
                title: string;
                canonicalUrl: string;
                sourceName: string;
                sourceDomain: string;
                sourceType: string;
                publishedAt: Date | null;
                discoveredAt: Date;
                summary: string | null;
                whyTryIt: string | null;
                section: string | null;
                category: string | null;
                score: number;
                scoreReason: string | null;
                isOfficialSource: boolean;
                contentHash: string;
                status: string;
                createdAt: Date;
                updatedAt: Date;
            };
        } & {
            digestId: string;
            newsItemId: string;
            position: number;
        })[];
    } & {
        error: string | null;
        id: string;
        publishedAt: Date | null;
        status: string;
        createdAt: Date;
        updatedAt: Date;
        itemCount: number;
        digestDate: Date;
        content: string | null;
    })[]>;
}
