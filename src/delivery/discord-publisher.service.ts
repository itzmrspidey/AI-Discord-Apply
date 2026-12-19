import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EditedItem } from '../curation/groq-editorial.service';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

@Injectable()
export class DiscordPublisherService {
  private readonly logger = new Logger(DiscordPublisherService.name);
  constructor(private readonly config: ConfigService) {}

  format(items: EditedItem[], lookup: Map<string, { title: string; url: string; sourceName: string; publishedAt: Date | null }>): string {
    const launches = items.filter((i) => i.section === 'NEW_LAUNCH');
    const updates = items.filter((i) => i.section === 'FEATURE_UPDATE');
    const lines: string[] = ['# ☕ AI Daily', `*${new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long' })} · IST*`, ''];
    const addSection = (heading: string, sectionItems: EditedItem[]) => {
      if (!sectionItems.length) return;
      lines.push(`## ${heading}`, '');
      for (const item of sectionItems) {
        const source = lookup.get(item.id);
        if (!source) continue;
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

  getChunks(content: string, limit = 1900): string[] {
    return this.chunk(content, limit);
  }

  async publish(
    content: string,
    startChunkIndex = 0,
    onChunkPublished?: (chunkIndex: number) => Promise<void>,
  ): Promise<void> {
    if (!content.trim()) return;
    const webhook = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhook) throw new Error('DISCORD_WEBHOOK_URL is not configured');
    // Discord webhook messages have a 2,000 character content limit.
    const chunks = this.chunk(content, 1900);
    for (let i = startChunkIndex; i < chunks.length; i++) {
      const chunk = chunks[i];
      let attempts = 0;
      while (true) {
        const response = await fetch(`${webhook}?wait=true`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: chunk, allowed_mentions: { parse: [] } }),
        });
        if (response.ok) {
          if (onChunkPublished) {
            await onChunkPublished(i);
          }
          break;
        }
        if (response.status === 429 && attempts < 3) {
          const data: unknown = await response.json().catch(() => ({}));
          const retryAfter = isRecord(data) ? data.retry_after : undefined;
          const retryAfterSeconds =
            typeof retryAfter === 'number' || typeof retryAfter === 'string' ? Number(retryAfter) : 1;
          const delay = Math.max(1000, (Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : 1) * 1000);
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

  private chunk(content: string, limit: number): string[] {
    if (content.length <= limit) return [content];
    const result: string[] = [];
    let current = '';
    for (const paragraph of content.split('\n\n')) {
      const next = current ? `${current}\n\n${paragraph}` : paragraph;
      if (next.length > limit && current) {
        result.push(current);
        current = paragraph;
      } else current = next;
      while (current.length > limit) {
        result.push(current.slice(0, limit));
        current = current.slice(limit);
      }
    }
    if (current) result.push(current);
    return result;
  }
}
