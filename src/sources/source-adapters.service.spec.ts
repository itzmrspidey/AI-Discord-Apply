import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { SourceAdaptersService } from './source-adapters.service';

describe('SourceAdaptersService', () => {
  let service: SourceAdaptersService;
  let configService: { get: jest.Mock };

  beforeEach(async () => {
    configService = {
      get: jest.fn((key: string, defaultValue?: unknown) => {
        if (key === 'RSS_FEEDS') return '[]';
        if (key === 'GITHUB_REPOS') return 'owner/repo1,owner/repo2';
        if (key === 'GITHUB_TOKEN') return 'fake-token';
        if (key === 'GITHUB_TIMEOUT') return 1000;
        if (key === 'GITHUB_CONCURRENCY') return 2;
        return defaultValue;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SourceAdaptersService,
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<SourceAdaptersService>(SourceAdaptersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should collect GitHub releases successfully', async () => {
    const mockReleases = [
      {
        draft: false,
        prerelease: false,
        name: 'v1.0.0',
        tag_name: 'v1.0.0',
        html_url: 'https://github.com/owner/repo1/releases/tag/v1.0.0',
        published_at: '2026-01-01T00:00:00Z',
        body: 'Release notes',
      },
    ];

    const globalFetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async () => {
      return {
        ok: true,
        json: async () => mockReleases,
      } as Response;
    });

    const candidates = await service.collect();
    expect(globalFetchSpy).toHaveBeenCalledTimes(2);
    expect(candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'owner/repo1: v1.0.0',
          sourceType: 'GITHUB_RELEASE',
          sourceName: 'GitHub Releases (owner/repo1)',
        }),
      ]),
    );

    globalFetchSpy.mockRestore();
  });

  it('should handle per-repository failure and timeout gracefully without stalling digest', async () => {
    const globalFetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('repo1')) {
        return {
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
        } as Response;
      }
      if (String(url).includes('repo2')) {
        throw new Error('Timeout / AbortError');
      }
      return { ok: true, json: async () => [] } as Response;
    });

    const candidates = await service.collect();
    expect(candidates).toEqual([]);
    expect(globalFetchSpy).toHaveBeenCalledTimes(2);

    globalFetchSpy.mockRestore();
  });
});
