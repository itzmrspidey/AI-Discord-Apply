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
var DigestRunnerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DigestRunnerService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const curation_service_1 = require("../curation/curation.service");
const source_adapters_service_1 = require("../sources/source-adapters.service");
const discord_publisher_service_1 = require("../delivery/discord-publisher.service");
let DigestRunnerService = DigestRunnerService_1 = class DigestRunnerService {
    prisma;
    curation;
    sources;
    publisher;
    logger = new common_1.Logger(DigestRunnerService_1.name);
    running = false;
    constructor(prisma, curation, sources, publisher) {
        this.prisma = prisma;
        this.curation = curation;
        this.sources = sources;
        this.publisher = publisher;
    }
    async run(trigger) {
        if (this.running)
            return { status: 'skipped', reason: 'A digest run is already in progress' };
        this.running = true;
        const digestDate = this.startOfTodayIST();
        let digest = await this.prisma.digest.findUnique({ where: { digestDate } });
        if (digest?.status === 'PUBLISHED') {
            this.running = false;
            return { status: 'skipped', reason: 'Digest already published for this IST date' };
        }
        if (!digest) {
            digest = await this.prisma.digest.create({ data: { digestDate, status: 'RUNNING' } });
        }
        else {
            digest = await this.prisma.digest.update({ where: { id: digest.id }, data: { status: 'RUNNING', error: null } });
        }
        try {
            const edited = await this.curation.curate();
            if (edited.length === 0) {
                await this.prisma.digest.update({
                    where: { id: digest.id },
                    data: { status: 'EMPTY', itemCount: 0, content: null, publishedAt: null },
                });
                this.logger.log('No stories passed the quality gate; nothing posted.');
                return { status: 'empty', itemCount: 0 };
            }
            const rows = await this.prisma.newsItem.findMany({ where: { id: { in: edited.map((i) => i.id) } } });
            const lookup = new Map(rows.map((r) => [
                r.id,
                { title: r.title, url: r.url, sourceName: r.sourceName, publishedAt: r.publishedAt },
            ]));
            const content = this.publisher.format(edited, lookup);
            await this.publisher.publish(content);
            await this.prisma.$transaction(async (tx) => {
                await tx.digest.update({
                    where: { id: digest.id },
                    data: {
                        status: 'PUBLISHED',
                        itemCount: edited.length,
                        content,
                        publishedAt: new Date(),
                        items: {
                            create: edited.map((item, index) => ({ newsItemId: item.id, position: index + 1 })),
                        },
                    },
                });
                await tx.newsItem.updateMany({
                    where: { id: { in: edited.map((i) => i.id) } },
                    data: { status: 'PUBLISHED' },
                });
            });
            return { status: 'published', itemCount: edited.length };
        }
        catch (error) {
            this.logger.error(`Digest run failed: ${String(error)}`);
            await this.prisma.digest.update({
                where: { id: digest.id },
                data: { status: 'FAILED', error: String(error).slice(0, 2000) },
            }).catch(() => undefined);
            throw error;
        }
        finally {
            this.running = false;
        }
    }
    startOfTodayIST() {
        const now = new Date();
        const istNow = new Date(now.getTime() + 330 * 60_000);
        return new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - 330 * 60_000);
    }
};
exports.DigestRunnerService = DigestRunnerService;
exports.DigestRunnerService = DigestRunnerService = DigestRunnerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        curation_service_1.CurationService,
        source_adapters_service_1.SourceAdaptersService,
        discord_publisher_service_1.DiscordPublisherService])
], DigestRunnerService);
//# sourceMappingURL=digest-runner.service.js.map