import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CurationService } from '../curation/curation.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { DiscordPublisherService } from '../delivery/discord-publisher.service';

function isPrismaError(error: unknown): error is { code: string } {
  return typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code: unknown }).code === 'string';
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
    let digest: { id: string; status: string; digestDate: Date } | null = null;

    try {
      const existing = await this.prisma.digest.findUnique({
        where: { digestDate },
        select: { id: true, status: true },
      });
      if (existing?.status === 'PUBLISHED') {
        this.running = false;
        return { status: 'skipped', reason: 'Digest already published for this IST date' };
      }
      if (existing?.status === 'RUNNING') {
        this.running = false;
        return { status: 'skipped', reason: 'A digest run is already in progress' };
      }

      const updateResult = await this.prisma.digest.updateMany({
        where: {
          digestDate,
          status: { notIn: ['RUNNING', 'PUBLISHED'] },
        },
        data: {
          status: 'RUNNING',
          error: null,
        },
      });

      if (updateResult.count > 0) {
        digest = await this.prisma.digest.findUnique({
          where: { digestDate },
          select: { id: true, status: true, digestDate: true },
        });
      } else {
        const current = await this.prisma.digest.findUnique({
          where: { digestDate },
          select: { id: true, status: true, digestDate: true },
        });
        if (current?.status === 'PUBLISHED') {
          this.running = false;
          return { status: 'skipped', reason: 'Digest already published for this IST date' };
        }
        if (current?.status === 'RUNNING') {
          this.running = false;
          return { status: 'skipped', reason: 'A digest run is already in progress' };
        }

        try {
          digest = await this.prisma.digest.create({
            data: { digestDate, status: 'RUNNING' },
            select: { id: true, status: true, digestDate: true },
          });
        } catch (error: unknown) {
          if (isPrismaError(error) && error.code === 'P2002') {
            const raced = await this.prisma.digest.findUnique({
              where: { digestDate },
              select: { id: true, status: true, digestDate: true },
            });
            if (raced?.status === 'PUBLISHED') {
              this.running = false;
              return { status: 'skipped', reason: 'Digest already published for this IST date' };
            }
            if (raced?.status === 'RUNNING') {
              this.running = false;
              return { status: 'skipped', reason: 'A digest run is already in progress' };
            }
            if (raced) {
              await this.prisma.digest.update({
                where: { id: raced.id },
                data: { status: 'RUNNING', error: null },
              });
              digest = raced;
            } else {
              throw error;
            }
          } else {
            throw error;
          }
        }
      }

      if (!digest) {
        this.running = false;
        return { status: 'skipped', reason: 'Could not acquire digest run claim' };
      }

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
      const claimedDigestId = digest.id;
      await this.prisma.$transaction(async (tx) => {
        await tx.digest.update({
          where: { id: claimedDigestId },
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
      if (digest) {
        await this.prisma.digest.update({
          where: { id: digest.id },
          data: { status: 'FAILED', error: String(error).slice(0, 2000) },
        }).catch(() => undefined);
      }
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
