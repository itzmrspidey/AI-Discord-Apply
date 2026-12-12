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
var DiscordPublisherService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DiscordPublisherService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
let DiscordPublisherService = DiscordPublisherService_1 = class DiscordPublisherService {
    config;
    logger = new common_1.Logger(DiscordPublisherService_1.name);
    constructor(config) {
        this.config = config;
    }
    format(items, lookup) {
        const launches = items.filter((i) => i.section === 'NEW_LAUNCH');
        const updates = items.filter((i) => i.section === 'FEATURE_UPDATE');
        const lines = ['# ☕ AI Daily', `*${new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long' })} · IST*`, ''];
        const addSection = (heading, sectionItems) => {
            if (!sectionItems.length)
                return;
            lines.push(`## ${heading}`, '');
            for (const item of sectionItems) {
                const source = lookup.get(item.id);
                if (!source)
                    continue;
                lines.push(`**${source.title.replace(/([\\*_`~|>])/g, '\\$1')}**`);
                lines.push(item.summary);
                lines.push(`**Why try it:** ${item.whyTryIt}`);
                lines.push(`[Original source](${source.url}) · ${source.sourceName}`);
                lines.push('');
            }
        };
        addSection('🚀 New launches', launches);
        addSection('🛠️ Feature updates', updates);
        lines.push('*Only verified, useful updates. No filler.*');
        return lines.join('\n').trim();
    }
    async publish(content) {
        if (!content.trim())
            return;
        const webhook = this.config.get('DISCORD_WEBHOOK_URL');
        if (!webhook)
            throw new Error('DISCORD_WEBHOOK_URL is not configured');
        const chunks = this.chunk(content, 1900);
        for (const chunk of chunks) {
            let attempts = 0;
            while (true) {
                const response = await fetch(`${webhook}?wait=true`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ content: chunk, allowed_mentions: { parse: [] } }),
                });
                if (response.ok)
                    break;
                if (response.status === 429 && attempts < 3) {
                    const data = await response.json().catch(() => ({}));
                    const delay = Math.max(1000, Number(data.retry_after || 1) * 1000);
                    await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 10_000)));
                    attempts++;
                    continue;
                }
                const body = await response.text().catch(() => '');
                throw new Error(`Discord webhook failed (${response.status}): ${body.slice(0, 300)}`);
            }
        }
        this.logger.log('Digest posted to Discord');
    }
    chunk(content, limit) {
        if (content.length <= limit)
            return [content];
        const result = [];
        let current = '';
        for (const paragraph of content.split('\n\n')) {
            const next = current ? `${current}\n\n${paragraph}` : paragraph;
            if (next.length > limit && current) {
                result.push(current);
                current = paragraph;
            }
            else
                current = next;
            while (current.length > limit) {
                result.push(current.slice(0, limit));
                current = current.slice(limit);
            }
        }
        if (current)
            result.push(current);
        return result;
    }
};
exports.DiscordPublisherService = DiscordPublisherService;
exports.DiscordPublisherService = DiscordPublisherService = DiscordPublisherService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], DiscordPublisherService);
//# sourceMappingURL=discord-publisher.service.js.map