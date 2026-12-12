"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var CurationService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CurationService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const news_status_1 = require("./news-status");
const prisma_service_1 = require("../prisma/prisma.service");
const source_adapters_service_1 = require("../sources/source-adapters.service");
const groq_editorial_service_1 = require("./groq-editorial.service");
let CurationService = CurationService_1 = class CurationService {
    config;
    prisma;
    sources;
    editorial;
    logger = new common_1.Logger(CurationService_1.name);
    constructor(config, prisma, sources, editorial) {
        this.config = config;
        this.prisma = prisma;
        this.sources = sources;
        this.editorial = editorial;
    }
    async curate() {
        const lookbackHours = Number(this.config.get('LOOKBACK_HOURS', 36));
        const maxItems = Math.min(5, Math.max(0, Number(this.config.get('MAX_ITEMS', 5))));
        const minScore = Number(this.config.get('MIN_SCORE', 65));
        const cutoff = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
        const discovered = await this.sources.collect();
        this.logger.log(`Collected ${discovered.length} candidates from configured sources`);
        for (const candidate of discovered) {
            if (!candidate.isOfficialSource)
                continue;
            if (candidate.publishedAt && candidate.publishedAt < cutoff)
                continue;
            const contentHash = this.hash(`${candidate.title.toLowerCase()}|${candidate.canonicalUrl}`);
            try {
                await this.prisma.newsItem.upsert({
                    where: { url: candidate.url },
                    create: {
                        title: candidate.title,
                        url: candidate.url,
                        canonicalUrl: candidate.canonicalUrl,
                        sourceName: candidate.sourceName,
                        sourceDomain: candidate.sourceDomain,
                        sourceType: candidate.sourceType,
                        publishedAt: candidate.publishedAt,
                        summary: candidate.description,
                        category: candidate.category,
                        isOfficialSource: candidate.isOfficialSource,
                        contentHash,
                        status: news_status_1.NewsStatus.DISCOVERED,
                    },
                    update: {
                        title: candidate.title,
                        summary: candidate.description,
                        publishedAt: candidate.publishedAt,
                        contentHash,
                    },
                });
            }
            catch (error) {
                this.logger.warn(`Could not persist candidate "${candidate.title}": ${String(error)}`);
            }
        }
        if (maxItems === 0)
            return [];
        const previouslyPublished = await this.prisma.digestItem.findMany({
            select: { newsItemId: true },
        });
        const publishedIds = new Set(previouslyPublished.map((x) => x.newsItemId));
        const rows = await this.prisma.newsItem.findMany({
            where: {
                isOfficialSource: true,
                status: { not: news_status_1.NewsStatus.REJECTED },
                OR: [{ publishedAt: null }, { publishedAt: { gte: cutoff } }],
            },
            orderBy: [{ publishedAt: 'desc' }, { discoveredAt: 'desc' }],
            take: 250,
        });
        const scored = rows
            .filter((item) => !publishedIds.has(item.id))
            .map((item) => {
            const score = this.score({
                title: item.title,
                description: item.summary || '',
                category: item.category || '',
                sourceDomain: item.sourceDomain,
                publishedAt: item.publishedAt,
            });
            return { item, score };
        })
            .filter(({ score }) => score >= minScore)
            .sort((a, b) => b.score - a.score)
            .slice(0, 30);
        for (const { item, score } of scored) {
            await this.prisma.newsItem.update({
                where: { id: item.id },
                data: { score, scoreReason: `Deterministic relevance score ${score}/100`, status: news_status_1.NewsStatus.SCORED },
            });
        }
        const candidates = scored.map(({ item, score }) => ({
            id: item.id,
            title: item.title,
            url: item.url,
            sourceName: item.sourceName,
            publishedAt: item.publishedAt,
            description: item.summary || '',
            category: item.category,
            score,
            scoreReason: `Deterministic relevance score ${score}/100`,
        }));
        const edited = await this.editorial.edit(candidates, maxItems);
        const selectedIds = new Set(edited.map((x) => x.id));
        await this.prisma.newsItem.updateMany({
            where: { id: { in: [...selectedIds] } },
            data: { status: news_status_1.NewsStatus.SELECTED },
        });
        return edited;
    }
    score(item) {
        const text = `${item.title} ${item.description}`.toLowerCase();
        let score = 35;
        const strong = [
            'launch', 'released', 'release', 'introducing', 'announcing', 'available now',
            'open source', 'open-source', 'model weights', 'benchmark', 'research paper',
            'new model', 'api', 'agent', 'coding', 'reasoning', 'multimodal',
            'breaking change', 'now supports', 'adds support', 'feature', 'general availability',
        ];
        const weak = ['webinar', 'podcast', 'opinion', 'sponsored', 'register now', 'thought leadership'];
        score += strong.filter((term) => text.includes(term)).length * 5;
        score -= weak.filter((term) => text.includes(term)).length * 18;
        if (item.category === 'research' || item.category === 'open-source')
            score += 8;
        if (item.publishedAt) {
            const hours = (Date.now() - item.publishedAt.getTime()) / 3_600_000;
            if (hours <= 24)
                score += 10;
            else if (hours <= 36)
                score += 5;
            else if (hours > 24 * 30)
                score -= 25;
        }
        if (item.title.length < 12 || item.description.length < 40)
            score -= 10;
        return Math.max(0, Math.min(100, score));
    }
    hash(value) {
        return (0, node_crypto_1.createHash)('sha256').update(value).digest('hex');
    }
};
exports.CurationService = CurationService;
exports.CurationService = CurationService = CurationService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService,
        prisma_service_1.PrismaService,
        source_adapters_service_1.SourceAdaptersService,
        groq_editorial_service_1.GroqEditorialService])
], CurationService);
//# sourceMappingURL=curation.service.js.map