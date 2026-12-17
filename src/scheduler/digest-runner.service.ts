import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CurationService } from '../curation/curation.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { DiscordPublisherService } from '../delivery/discord-publisher.service';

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
    let digest = await this.prisma.digest.findUnique({ where: { digestDate } });
    if (digest?.status === 'PUBLISHED') {
      this.running = false;
      return { status: 'skipped', reason: 'Digest already published for this IST date' };
    }
    if (!digest) {
      digest = await this.prisma.digest.create({ data: { digestDate, status: 'RUNNING' } });
    } else {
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
      const lookup = new Map<string, {
        title: string;
        url: string;
        sourceName: string;
        publishedAt: Date | null;
      }>(rows.map((r): [string, { title: string; url: string; sourceName: string; publishedAt: Date | null }] => [
        r.id,
        { title: r.title, url: r.url, sourceName: r.sourceName, publishedAt: r.publishedAt },
      ]));
      const content = this.publisher.format(edited, lookup);
      await this.publisher.publish(content);
      await this.prisma.$transaction(async (tx) => {
        await tx.digest.update({
          where: { id: digest!.id },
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
    } catch (error) {
      this.logger.error(`Digest run failed: ${String(error)}`);
      await this.prisma.digest.update({
        where: { id: digest.id },
        data: { status: 'FAILED', error: String(error).slice(0, 2000) },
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
