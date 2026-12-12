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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var SourceAdaptersService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SourceAdaptersService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const rss_parser_1 = __importDefault(require("rss-parser"));
let SourceAdaptersService = SourceAdaptersService_1 = class SourceAdaptersService {
    config;
    logger = new common_1.Logger(SourceAdaptersService_1.name);
    parser = new rss_parser_1.default({
        timeout: 15000,
        headers: { 'User-Agent': 'AI-Daily-Bot/1.0 (daily AI news curator)' },
    });
    constructor(config) {
        this.config = config;
    }
    async collect() {
        const [rss, github] = await Promise.allSettled([
            this.collectRss(),
            this.collectGithubReleases(),
        ]);
        const items = [];
        if (rss.status === 'fulfilled')
            items.push(...rss.value);
        else
            this.logger.warn(`RSS collection failed: ${String(rss.reason)}`);
        if (github.status === 'fulfilled')
            items.push(...github.value);
        else
            this.logger.warn(`GitHub collection failed: ${String(github.reason)}`);
        return items;
    }
    parseFeeds() {
        const raw = this.config.get('RSS_FEEDS', '[]');
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.filter((f) => f && typeof f.name === 'string' && typeof f.url === 'string' && typeof f.domain === 'string') : [];
        }
        catch {
            this.logger.error('RSS_FEEDS must be a valid JSON array');
            return [];
        }
    }
    async collectRss() {
        const feeds = this.parseFeeds();
        const results = await Promise.allSettled(feeds.map(async (feed) => {
            const parsed = await this.parser.parseURL(feed.url);
            const out = [];
            for (const item of parsed.items || []) {
                const url = item.link?.trim();
                const title = item.title?.trim();
                if (!url || !title)
                    continue;
                let parsedUrl;
                try {
                    parsedUrl = new URL(url);
                }
                catch {
                    continue;
                }
                if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:')
                    continue;
                const actualDomain = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
                const configuredDomain = feed.domain.toLowerCase().replace(/^www\./, '');
                const isOfficialSource = actualDomain === configuredDomain || actualDomain.endsWith(`.${configuredDomain}`);
                const publishedRaw = item.isoDate || item.pubDate;
                const published = publishedRaw ? new Date(publishedRaw) : null;
                out.push({
                    title,
                    url,
                    canonicalUrl: this.canonicalize(url),
                    sourceName: feed.name,
                    sourceDomain: actualDomain,
                    sourceType: 'RSS',
                    publishedAt: published && !Number.isNaN(published.getTime()) ? published : null,
                    description: this.stripHtml(item.contentSnippet || item.content || item.summary || ''),
                    category: feed.category || 'tools',
                    isOfficialSource,
                });
            }
            return out;
        }));
        return results.flatMap((r) => {
            if (r.status === 'fulfilled')
                return r.value;
            this.logger.warn(`One RSS feed failed: ${String(r.reason)}`);
            return [];
        });
    }
    async collectGithubReleases() {
        const repos = (this.config.get('GITHUB_REPOS', '') || '')
            .split(',').map((s) => s.trim()).filter(Boolean);
        const token = this.config.get('GITHUB_TOKEN', '');
        const results = await Promise.allSettled(repos.map(async (repo) => {
            if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo))
                return [];
            const headers = {
                Accept: 'application/vnd.github+json',
                'User-Agent': 'AI-Daily-Bot/1.0',
                'X-GitHub-Api-Version': '2022-11-28',
            };
            if (token)
                headers.Authorization = `Bearer ${token}`;
            const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=5`, { headers });
            if (!response.ok)
                throw new Error(`GitHub ${repo}: HTTP ${response.status}`);
            const releases = await response.json();
            return releases.filter((r) => !r.draft && !r.prerelease).map((r) => ({
                title: `${repo}: ${r.name || r.tag_name}`,
                url: String(r.html_url),
                canonicalUrl: this.canonicalize(String(r.html_url)),
                sourceName: `GitHub Releases (${repo})`,
                sourceDomain: 'github.com',
                sourceType: 'GITHUB_RELEASE',
                publishedAt: r.published_at ? new Date(r.published_at) : null,
                description: this.stripHtml(String(r.body || '')).slice(0, 6000),
                category: 'open-source',
                isOfficialSource: true,
            }));
        }));
        return results.flatMap((r) => {
            if (r.status === 'fulfilled')
                return r.value;
            this.logger.warn(`GitHub release fetch failed: ${String(r.reason)}`);
            return [];
        });
    }
    canonicalize(raw) {
        try {
            const u = new URL(raw);
            u.hash = '';
            ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'source'].forEach((k) => u.searchParams.delete(k));
            u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
            if (u.pathname.length > 1)
                u.pathname = u.pathname.replace(/\/+$/, '');
            return u.toString();
        }
        catch {
            return raw.trim();
        }
    }
    stripHtml(value) {
        return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
    }
};
exports.SourceAdaptersService = SourceAdaptersService;
exports.SourceAdaptersService = SourceAdaptersService = SourceAdaptersService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], SourceAdaptersService);
//# sourceMappingURL=source-adapters.service.js.map