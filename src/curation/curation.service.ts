import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { NewsStatus } from './news-status';
import { PrismaService } from '../prisma/prisma.service';
import { Candidate, SourceAdaptersService } from '../sources/source-adapters.service';
import { EditedItem, GroqEditorialService } from './groq-editorial.service';

@Injectable()
export class CurationService {
  private readonly logger = new Logger(CurationService.name);
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly sources: SourceAdaptersService,
    private readonly editorial: GroqEditorialService,
  ) {}

  async curate(): Promise<EditedItem[]> {
    const lookbackHours = Number(this.config.get('LOOKBACK_HOURS', 36));
    const maxItems = Math.min(5, Math.max(0, Number(this.config.get('MAX_ITEMS', 5))));
    const minScore = Number(this.config.get('MIN_SCORE', 65));
    const cutoff = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
    const discovered = await this.sources.collect();
    this.logger.log(`Collected ${discovered.length} candidates from configured sources`);

    for (const candidate of discovered) {
      if (!candidate.isOfficialSource) continue;
      if (candidate.publishedAt && candidate.publishedAt < cutoff) continue;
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
            status: NewsStatus.DISCOVERED,
          },
          update: {
            title: candidate.title,
            summary: candidate.description,
            publishedAt: candidate.publishedAt,
            contentHash,
          },
        });
      } catch (error) {
        this.logger.warn(`Could not persist candidate "${candidate.title}": ${String(error)}`);
      }
    }

    if (maxItems === 0) return [];
    const previouslyPublished = await this.prisma.digestItem.findMany({
      select: { newsItemId: true },
    });
    const publishedIds = new Set(previouslyPublished.map((x) => x.newsItemId));
    const rows = await this.prisma.newsItem.findMany({
      where: {
        isOfficialSource: true,
        status: { not: NewsStatus.REJECTED },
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
        data: { score, scoreReason: `Deterministic relevance score ${score}/100`, status: NewsStatus.SCORED },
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
      data: { status: NewsStatus.SELECTED },
    });
    return edited;
  }

  private score(item: {
    title: string; description: string; category: string;
    sourceDomain: string; publishedAt: Date | null;
  }): number {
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
    if (item.category === 'research' || item.category === 'open-source') score += 8;
    if (item.publishedAt) {
      const hours = (Date.now() - item.publishedAt.getTime()) / 3_600_000;
      if (hours <= 24) score += 10;
      else if (hours <= 36) score += 5;
      else if (hours > 24 * 30) score -= 25;
    }
    if (item.title.length < 12 || item.description.length < 40) score -= 10;
    return Math.max(0, Math.min(100, score));
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
