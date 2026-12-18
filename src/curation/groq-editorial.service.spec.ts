import { ConfigService } from '@nestjs/config';
import { GroqEditorialService, EditorialCandidate } from './groq-editorial.service';

// Mock groq-sdk
jest.mock('groq-sdk', () => {
  return {
    default: jest.fn().mockImplementation(() => ({
      chat: {
        completions: {
          create: jest.fn(),
        },
      },
    })),
  };
});

describe('GroqEditorialService', () => {
  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: unknown) => {
      if (key === 'GROQ_API_KEY') return 'test-groq-key';
      if (key === 'GROQ_MODEL') return 'llama-3.3-70b-versatile';
      if (key === 'MIN_SCORE') return 65;
      return defaultValue;
    }),
  } as unknown as ConfigService;

  const mockConfigServiceWithoutKey = {
    get: jest.fn((key: string, defaultValue?: unknown) => {
      if (key === 'GROQ_API_KEY') return undefined;
      if (key === 'MIN_SCORE') return 65;
      return defaultValue;
    }),
  } as unknown as ConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should use deterministic fallback when GROQ_API_KEY is missing', async () => {
    const service = new GroqEditorialService(mockConfigServiceWithoutKey);
    const candidate: EditorialCandidate = {
      id: 'item-1',
      title: 'New AI Model Released',
      url: 'https://example.com/model',
      sourceName: 'Example Source',
      publishedAt: new Date(),
      description: 'An incredible new open-source model is released today with state-of-the-art benchmarks.',
      category: 'open-source',
      score: 85,
      scoreReason: 'Deterministic relevance score 85/100',
    };

    const results = await service.edit([candidate], 5);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe('item-1');
    expect(results[0].section).toBe('FEATURE_UPDATE');
    expect(results[0].score).toBe(85);
  });

  it('should filter, sanitize, and map editorial response when Groq API client is available', async () => {
    const service = new GroqEditorialService(mockConfigService);
    const client = (service as unknown as { client: { chat: { completions: { create: jest.Mock } } } }).client;
    client.chat.completions.create.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              items: [
                {
                  id: 'item-1',
                  section: 'NEW_LAUNCH',
                  summary: 'Exciting new launch summary.',
                  whyTryIt: 'Great for workflows.',
                  score: 90,
                  scoreReason: 'High utility.',
                },
                {
                  id: 'item-2',
                  section: 'INVALID_SECTION',
                  summary: 'Should be filtered out',
                  whyTryIt: 'N/A',
                  score: 80,
                  scoreReason: 'Invalid section',
                },
                {
                  id: 'item-low',
                  section: 'FEATURE_UPDATE',
                  summary: 'Low score item',
                  whyTryIt: 'N/A',
                  score: 50,
                  scoreReason: 'Below threshold',
                },
              ],
            }),
          },
        },
      ],
    });

    const candidates: EditorialCandidate[] = [
      {
        id: 'item-1',
        title: 'New AI Launch',
        url: 'https://example.com/launch',
        sourceName: 'Example',
        publishedAt: new Date(),
        description: 'New model launch description.',
        category: 'research',
        score: 85,
        scoreReason: 'Good score',
      },
      {
        id: 'item-2',
        title: 'Another Item',
        url: 'https://example.com/other',
        sourceName: 'Example',
        publishedAt: new Date(),
        description: 'Description 2.',
        category: 'tools',
        score: 80,
        scoreReason: 'Good score',
      },
      {
        id: 'item-low',
        title: 'Low Score Item',
        url: 'https://example.com/low',
        sourceName: 'Example',
        publishedAt: new Date(),
        description: 'Description low.',
        category: 'tools',
        score: 70,
        scoreReason: 'Score reason',
      },
    ];

    const results = await service.edit(candidates, 5);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe('item-1');
    expect(results[0].section).toBe('NEW_LAUNCH');
    expect(results[0].score).toBe(90);
  });

  it('should handle API errors and invalid JSON gracefully by returning empty array', async () => {
    const service = new GroqEditorialService(mockConfigService);
    const client = (service as unknown as { client: { chat: { completions: { create: jest.Mock } } } }).client;
    client.chat.completions.create.mockRejectedValueOnce(new Error('Groq API error'));

    const candidates: EditorialCandidate[] = [
      {
        id: 'item-1',
        title: 'Test',
        url: 'https://example.com',
        sourceName: 'Example',
        publishedAt: new Date(),
        description: 'Description',
        category: 'tools',
        score: 80,
        scoreReason: 'Reason',
      },
    ];

    const results = await service.edit(candidates, 5);
    expect(results).toEqual([]);
  });
});
