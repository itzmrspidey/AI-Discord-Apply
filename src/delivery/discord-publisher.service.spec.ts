import { ConfigService } from '@nestjs/config';
import { DiscordPublisherService } from './discord-publisher.service';
import { EditedItem } from '../curation/groq-editorial.service';

describe('DiscordPublisherService', () => {
  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: unknown) => {
      if (key === 'DISCORD_WEBHOOK_URL') return 'https://discord.com/api/webhooks/test/token';
      return defaultValue;
    }),
  } as unknown as ConfigService;

  const mockConfigServiceWithoutWebhook = {
    get: jest.fn((key: string, defaultValue?: unknown) => {
      if (key === 'DISCORD_WEBHOOK_URL') return undefined;
      return defaultValue;
    }),
  } as unknown as ConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('format', () => {
    it('should format edited items into markdown with escaped special characters', () => {
      const service = new DiscordPublisherService(mockConfigService);
      const items: EditedItem[] = [
        {
          id: 'item-1',
          section: 'NEW_LAUNCH',
          summary: 'An incredible new launch that changes everything.',
          whyTryIt: 'Test workflows with new features.',
          score: 90,
          scoreReason: 'High score',
        },
      ];
      const lookup = new Map([
        [
          'item-1',
          {
            title: 'Model *Release* & Update [v1.0]',
            url: 'https://example.com/release',
            sourceName: 'Example Source',
            publishedAt: new Date('2026-03-01T00:00:00Z'),
          },
        ],
      ]);

      const formatted = service.format(items, lookup);
      expect(formatted).toContain('# ☕ AI Daily');
      expect(formatted).toContain('## 🚀 New launches');
      expect(formatted).toContain('Model \\*Release\\* & Update \\[v1.0\\]');
      expect(formatted).toContain('An incredible new launch that changes everything.');
      expect(formatted).toContain('**Why try it:** Test workflows with new features.');
      expect(formatted).toContain('[Original source](https://example.com/release) · Example Source');
    });

    it('should return empty/omitted sections when no items match', () => {
      const service = new DiscordPublisherService(mockConfigService);
      const formatted = service.format([], new Map());
      expect(formatted).toContain('# ☕ AI Daily');
      expect(formatted).not.toContain('## 🚀 New launches');
      expect(formatted).not.toContain('## 🛠️ Feature updates');
    });
  });

  describe('publish', () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = originalFetch;
    });

    it('should throw error when DISCORD_WEBHOOK_URL is not configured', async () => {
      const service = new DiscordPublisherService(mockConfigServiceWithoutWebhook);
      await expect(service.publish('test content')).rejects.toThrow('DISCORD_WEBHOOK_URL is not configured');
    });

    it('should do nothing when content is empty', async () => {
      const service = new DiscordPublisherService(mockConfigService);
      const mockFetch = jest.fn();
      globalThis.fetch = mockFetch;

      await service.publish('   ');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('should successfully post message to webhook', async () => {
      const service = new DiscordPublisherService(mockConfigService);
      const mockFetch = jest.fn().mockResolvedValueOnce({
        ok: true,
      } as unknown as Response);
      globalThis.fetch = mockFetch;

      await service.publish('Hello Discord');
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://discord.com/api/webhooks/test/token?wait=true',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    it('should retry on 429 rate limit response and succeed', async () => {
      const service = new DiscordPublisherService(mockConfigService);
      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          json: async () => ({ retry_after: 0.01 }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
        } as unknown as Response);
      globalThis.fetch = mockFetch;

      await service.publish('Hello Discord');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should throw error on non-ok status code other than 429', async () => {
      const service = new DiscordPublisherService(mockConfigService);
      const mockFetch = jest.fn().mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => 'Internal Server Error',
      } as unknown as Response);
      globalThis.fetch = mockFetch;

      await expect(service.publish('Hello Discord')).rejects.toThrow('Discord webhook failed (500)');
    });
  });
});
