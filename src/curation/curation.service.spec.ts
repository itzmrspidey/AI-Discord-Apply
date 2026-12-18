import { ConfigService } from '@nestjs/config';
import { CurationService } from './curation.service';
import { PrismaService } from '../prisma/prisma.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { GroqEditorialService } from './groq-editorial.service';
import { NewsStatus } from './news-status';

describe('CurationService', () => {
  let curationService: CurationService;
  let mockConfig: ConfigService;
  let mockPrisma: PrismaService;
  let mockSources: SourceAdaptersService;
  let mockEditorial: GroqEditorialService;

  beforeEach(() => {
    mockConfig = {
      get: jest.fn((key: string, defaultValue?: unknown) => {
        if (key === 'LOOKBACK_HOURS') return 36;
        if (key === 'MAX_ITEMS') return 3;
        if (key === 'MIN_SCORE') return 65;
        return defaultValue;
      }),
    } as unknown as ConfigService;

    mockPrisma = {
      newsItem: {
        upsert: jest.fn().mockResolvedValue({ id: 'item-1' }),
        findMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({}),
      },
      digestItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;

    mockSources = {
      collect: jest.fn(),
    } as unknown as SourceAdaptersService;

    mockEditorial = {
      edit: jest.fn().mockResolvedValue([
        {
          id: 'item-1',
          section: 'NEW_LAUNCH',
          summary: 'Summary 1',
          whyTryIt: 'Try this',
          score: 85,
          scoreReason: 'Reason',
        },
      ]),
    } as unknown as GroqEditorialService;

    curationService = new CurationService(mockConfig, mockPrisma, mockSources, mockEditorial);
  });

  describe('source validation and curation flow', () => {
    it('should skip unofficial sources and old publications during candidate collection', async () => {
      const now = new Date();
      const oldDate = new Date(now.getTime() - 48 * 3600 * 1000); // 48 hours ago (beyond 36h lookback)

      const collectedCandidates = [
        {
          title: 'Official Recent Launch of AI Agent Model',
          url: 'https://example.com/launch',
          canonicalUrl: 'https://example.com/launch',
          sourceName: 'Example',
          sourceDomain: 'example.com',
          sourceType: 'rss',
          publishedAt: now,
          description: 'We are announcing the release of our new coding agent model with benchmark results.',
          category: 'research',
          isOfficialSource: true,
        },
        {
          title: 'Unofficial Rumor Post',
          url: 'https://other.com/rumor',
          canonicalUrl: 'https://other.com/rumor',
          sourceName: 'Other',
          sourceDomain: 'other.com',
          sourceType: 'rss',
          publishedAt: now,
          description: 'Rumors about AI model release.',
          category: 'news',
          isOfficialSource: false,
        },
        {
          title: 'Old Official Release',
          url: 'https://example.com/old',
          canonicalUrl: 'https://example.com/old',
          sourceName: 'Example',
          sourceDomain: 'example.com',
          sourceType: 'rss',
          publishedAt: oldDate,
          description: 'Old announcement release.',
          category: 'research',
          isOfficialSource: true,
        },
      ];

      (mockSources.collect as jest.Mock).mockResolvedValueOnce(collectedCandidates);
      (mockPrisma.newsItem.findMany as jest.Mock).mockResolvedValueOnce([
        {
          id: 'item-1',
          title: 'Official Recent Launch of AI Agent Model',
          summary: 'We are announcing the release of our new coding agent model with benchmark results.',
          category: 'research',
          sourceDomain: 'example.com',
          publishedAt: now,
          status: NewsStatus.DISCOVERED,
        },
      ]);

      const edited = await curationService.curate();

      expect(mockSources.collect).toHaveBeenCalled();
      expect(mockPrisma.newsItem.upsert).toHaveBeenCalledTimes(1);
      expect(mockPrisma.newsItem.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { url: 'https://example.com/launch' },
        }),
      );
      expect(edited).toHaveLength(1);
    });
  });

  describe('relevance scoring', () => {
    it('should compute high scores for relevant launch items and filter out low-scoring items', async () => {
      const now = new Date();
      const scoreMethod = (
        curationService as unknown as {
          score: (item: {
            title: string;
            description: string;
            category: string;
            sourceDomain: string;
            publishedAt: Date | null;
          }) => number;
        }
      ).score.bind(curationService);

      const highScoringItem = {
        title: 'Announcing New Release Open Source Model Available Now',
        description: 'Introducing a major new reasoning api agent model with benchmark paper.',
        category: 'research',
        sourceDomain: 'example.com',
        publishedAt: now,
      };

      const lowScoringItem = {
        title: 'Short',
        description: 'Webinar podcast opinion sponsored register now thought leadership.',
        category: 'marketing',
        sourceDomain: 'example.com',
        publishedAt: new Date(now.getTime() - 60 * 24 * 3600 * 1000),
      };

      const scoreHigh = scoreMethod(highScoringItem);
      const scoreLow = scoreMethod(lowScoringItem);

      expect(scoreHigh).toBeGreaterThanOrEqual(65);
      expect(scoreLow).toBeLessThan(65);
    });
  });
});
