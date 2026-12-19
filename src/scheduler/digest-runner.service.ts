import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CurationService } from '../curation/curation.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { DiscordPublisherService } from '../delivery/discord-publisher.service';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseProgress(errorStr: string | null): number {
  if (!errorStr) return 0;
  try {
    const parsed: unknown = JSON.parse(errorStr);
    if (isRecord(parsed) && typeof parsed.publishedChunks === 'number') {
      return parsed.publishedChunks;
    }
  } catch {
    // plain string error
  }
  return 0;
}

@Injectable()
export class DigestRunnerService {
  private readonly logger = new Logger(DigestRunnerService.name);
  private running = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly curation: CurationService,
    private readonly sources: SourceAdaptersService,
    private readonly publisher: DiscordPublisherService,
  ) {}

  async run(trigger: 'manual' | 'scheduled') {
    this.logger.log(`Starting ${trigger} digest run.`);
    if (this.running) return { status: 'skipped', reason: 'A digest run is already in progress' };
    this.running = true;
    const digestDate = this.startOfTodayIST();
    let digest = await this.prisma.digest.findUnique({
      where: { digestDate },
      include: { items: true },
    });
    if (digest?.status === 'PUBLISHED') {
      this.running = false;
      return { status: 'skipped', reason: 'Digest already published for this IST date' };
    }
    if (!digest) {
      digest = await this.prisma.digest.create({
        data: { digestDate, status: 'RUNNING' },
        include: { items: true },
      });
    } else {
      digest = await this.prisma.digest.update({
        where: { id: digest.id },
        data: { status: 'RUNNING' },
        include: { items: true },
      });
    }

    try {
      let content = digest.content;
      let newsItemIds: string[] = digest.items.map((i) => i.newsItemId);
      let itemCount = digest.itemCount;

      if (!content) {
        const edited = await this.curation.curate();
        if (edited.length === 0) {
          await this.prisma.digest.update({
            where: { id: digest.id },
            data: { status: 'EMPTY', itemCount: 0, content: null, publishedAt: null, error: null },
          });
          this.logger.log('No stories passed the quality gate; nothing posted.');
          return { status: 'empty', itemCount: 0 };
        }
        const rows = await this.prisma.newsItem.findMany({ where: { id: { in: edited.map((i) => i.id) } } });
        const lookup = new Map<string, {
          title: string;
          url: string;
          sourceName: string;
          publishedAt: Date | null;
        }>(rows.map((r): [string, { title: string; url: string; sourceName: string; publishedAt: Date | null }] => [
          r.id,
          { title: r.title, url: r.url, sourceName: r.sourceName, publishedAt: r.publishedAt },
        ]));
        content = this.publisher.format(edited, lookup);
        newsItemIds = edited.map((i) => i.id);
        itemCount = edited.length;

        digest = await this.prisma.digest.update({
          where: { id: digest.id },
          data: {
            content,
            itemCount,
            error: JSON.stringify({ publishedChunks: 0 }),
            items: {
              create: edited.map((item, index) => ({ newsItemId: item.id, position: index + 1 })),
            },
          },
          include: { items: true },
        });
      }

      const chunks = this.publisher.getChunks(content);
      const publishedChunks = parseProgress(digest.error);

      if (publishedChunks < chunks.length) {
        await this.publisher.publish(content, publishedChunks, async (chunkIndex) => {
          await this.prisma.digest.update({
            where: { id: digest!.id },
            data: { error: JSON.stringify({ publishedChunks: chunkIndex + 1 }) },
          });
        });
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.digest.update({
          where: { id: digest!.id },
          data: {
            status: 'PUBLISHED',
            itemCount,
            content,
            publishedAt: new Date(),
            error: null,
          },
        });
        if (newsItemIds.length > 0) {
          await tx.newsItem.updateMany({
            where: { id: { in: newsItemIds } },
            data: { status: 'PUBLISHED' },
          });
        }
      });
      return { status: 'published', itemCount };
    } catch (error) {
      this.logger.error(`Digest run failed: ${String(error)}`);
      let publishedChunks = 0;
      try {
        const parsed: unknown = digest.error ? JSON.parse(digest.error) : null;
        if (isRecord(parsed) && typeof parsed.publishedChunks === 'number') {
          publishedChunks = parsed.publishedChunks;
        }
      } catch {
        // ignore
      }
      const failurePayload = JSON.stringify({
        publishedChunks,
        lastError: String(error).slice(0, 1500),
      });
      await this.prisma.digest.update({
        where: { id: digest.id },
        data: { status: 'FAILED', error: failurePayload },
      }).catch(() => undefined);
      throw error;
    } finally {
      this.running = false;
    }
  }

  private startOfTodayIST(): Date {
    // Date object representing midnight in Asia/Kolkata, stored as UTC.
    const now = new Date();
    const istNow = new Date(now.getTime() + 330 * 60_000);
    return new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - 330 * 60_000);
  }
}
