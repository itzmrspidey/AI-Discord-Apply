import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Parser from 'rss-parser';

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

type GitHubRelease = {
  draft?: unknown;
  prerelease?: unknown;
  name?: unknown;
  tag_name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  body?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isGitHubRelease(value: unknown): value is GitHubRelease {
  return isRecord(value);
}

type FeedConfig = { name: string; url: string; domain: string; category?: string };

@Injectable()
export class SourceAdaptersService {
  private readonly logger = new Logger(SourceAdaptersService.name);
  private readonly parser = new Parser({
    timeout: 15000,
    headers: { 'User-Agent': 'AI-Daily-Bot/1.0 (daily AI news curator)' },
  });

  constructor(private readonly config: ConfigService) {}

  async collect(): Promise<Candidate[]> {
    const [rss, github] = await Promise.allSettled([
      this.collectRss(),
      this.collectGithubReleases(),
    ]);
    const items: Candidate[] = [];
    if (rss.status === 'fulfilled') items.push(...rss.value);
    else this.logger.warn(`RSS collection failed: ${String(rss.reason)}`);
    if (github.status === 'fulfilled') items.push(...github.value);
    else this.logger.warn(`GitHub collection failed: ${String(github.reason)}`);
    return items;
  }

  private parseFeeds(): FeedConfig[] {
    const raw = this.config.get<string>('RSS_FEEDS', '[]');
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(
        (f) => f && typeof f.name === 'string' && typeof f.url === 'string' && typeof f.domain === 'string',
      ) : [];
    } catch {
      this.logger.error('RSS_FEEDS must be a valid JSON array');
      return [];
    }
  }

  private async collectRss(): Promise<Candidate[]> {
    const feeds = this.parseFeeds();
    const results = await Promise.allSettled(feeds.map(async (feed) => {
      const parsed = await this.parser.parseURL(feed.url);
      const out: Candidate[] = [];
      for (const item of parsed.items || []) {
        const url = item.link?.trim();
        const title = item.title?.trim();
        if (!url || !title) continue;
        let parsedUrl: URL;
        try { parsedUrl = new URL(url); } catch { continue; }
        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') continue;
        const actualDomain = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
        const configuredDomain = feed.domain.toLowerCase().replace(/^www\./, '');
        // Do not mark syndicated/external links as official merely because they appeared in a feed.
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
      if (r.status === 'fulfilled') return r.value;
      this.logger.warn(`One RSS feed failed: ${String(r.reason)}`);
      return [];
    });
  }

  private async collectGithubReleases(): Promise<Candidate[]> {
    const repos = (this.config.get<string>('GITHUB_REPOS', '') || '')
      .split(',').map((s) => s.trim()).filter(Boolean);
    const token = this.config.get<string>('GITHUB_TOKEN', '');
    const timeoutMs = Number(this.config.get<number>('GITHUB_TIMEOUT', 15000));
    const concurrency = Number(this.config.get<number>('GITHUB_CONCURRENCY', 3));
    const candidates: Candidate[] = [];

    for (let i = 0; i < repos.length; i += concurrency) {
      const batch = repos.slice(i, i + concurrency);
      const batchResults = await Promise.allSettled(
        batch.map(async (repo) => {
          if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
            this.logger.warn(`GitHub release fetch failed for ${repo}: invalid repository name format`);
            return [];
          }
          const headers: Record<string, string> = {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'AI-Daily-Bot/1.0',
            'X-GitHub-Api-Version': '2022-11-28',
          };
          if (token) headers.Authorization = `Bearer ${token}`;

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
          try {
            const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=5`, {
              headers,
              signal: controller.signal,
            });
            if (!response.ok) {
              throw new Error(`HTTP ${response.status} ${response.statusText}`);
            }
            const payload: unknown = await response.json();
            if (!Array.isArray(payload)) {
              throw new Error('invalid releases response: expected array');
            }
            return payload
              .filter(isGitHubRelease)
              .filter((release) => release.draft === false && release.prerelease === false)
              .flatMap((release) => {
                if (typeof release.html_url !== 'string') return [];
                const releaseName =
                  typeof release.name === 'string' && release.name
                    ? release.name
                    : typeof release.tag_name === 'string'
                      ? release.tag_name
                      : 'Release';
                const publishedAt =
                  typeof release.published_at === 'string' ? new Date(release.published_at) : null;
                return [{
                  title: `${repo}: ${releaseName}`,
                  url: release.html_url,
                  canonicalUrl: this.canonicalize(release.html_url),
                  sourceName: `GitHub Releases (${repo})`,
                  sourceDomain: 'github.com',
                  sourceType: 'GITHUB_RELEASE' as const,
                  publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
                  description: this.stripHtml(typeof release.body === 'string' ? release.body : '').slice(0, 6000),
                  category: 'open-source',
                  isOfficialSource: true,
                }];
              });
          } catch (error: unknown) {
            const errMessage = error instanceof Error ? error.message : String(error);
            this.logger.warn(`GitHub release fetch failed for ${repo}: ${errMessage}`);
            return [];
          } finally {
            clearTimeout(timeoutId);
          }
        }),
      );

      for (const r of batchResults) {
        if (r.status === 'fulfilled') {
          candidates.push(...r.value);
        } else {
          this.logger.warn(`GitHub release batch fetch failed: ${String(r.reason)}`);
        }
      }
    }
    return candidates;
  }

  canonicalize(raw: string): string {
    try {
      const u = new URL(raw);
      u.hash = '';
      ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','ref','source'].forEach((k) => u.searchParams.delete(k));
      u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
      if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
      return u.toString();
    } catch { return raw.trim(); }
  }

  private stripHtml(value: string): string {
    return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  }
}
