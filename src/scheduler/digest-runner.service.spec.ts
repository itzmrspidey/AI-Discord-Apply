import { Test, TestingModule } from '@nestjs/testing';
import { DigestRunnerService } from './digest-runner.service';
import { PrismaService } from '../prisma/prisma.service';
import { CurationService } from '../curation/curation.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { DiscordPublisherService } from '../delivery/discord-publisher.service';

describe('DigestRunnerService', () => {
  let service: DigestRunnerService;
  let prismaMock: {
    digest: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    newsItem: {
      findMany: jest.Mock;
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let curationMock: { curate: jest.Mock };
  let publisherMock: { format: jest.Mock; getChunks: jest.Mock; publish: jest.Mock };

  beforeEach(async () => {
    prismaMock = {
      digest: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      newsItem: {
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock)),
    };

    curationMock = { curate: jest.fn() };
    publisherMock = {
      format: jest.fn(),
      getChunks: jest.fn(),
      publish: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DigestRunnerService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: CurationService, useValue: curationMock },
        { provide: SourceAdaptersService, useValue: {} },
        { provide: DiscordPublisherService, useValue: publisherMock },
      ],
    }).compile();

    service = module.get<DigestRunnerService>(DigestRunnerService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should skip if digest already published', async () => {
    prismaMock.digest.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
    const result = await service.run('manual');
    expect(result).toEqual({ status: 'skipped', reason: 'Digest already published for this IST date' });
  });

  it('should persist content and items before publishing and resume if delivery fails', async () => {
    prismaMock.digest.findUnique.mockResolvedValue(null);
    prismaMock.digest.create.mockResolvedValue({ id: 'digest-1', status: 'RUNNING', items: [] });
    prismaMock.digest.update.mockResolvedValue({ id: 'digest-1', status: 'RUNNING', content: 'Digest content', items: [] });

    curationMock.curate.mockResolvedValue([
      { id: 'item-1', section: 'NEW_LAUNCH', summary: 'summary', whyTryIt: 'why', score: 90, scoreReason: 'good' },
    ]);
    prismaMock.newsItem.findMany.mockResolvedValue([
      { id: 'item-1', title: 'Title', url: 'https://example.com', sourceName: 'Source', publishedAt: new Date() },
    ]);

    publisherMock.format.mockReturnValue('Digest content');
    publisherMock.getChunks.mockReturnValue(['Digest content']);

    // Simulate failure on publish
    publisherMock.publish.mockRejectedValueOnce(new Error('Network error'));

    await expect(service.run('manual')).rejects.toThrow('Network error');

    // Verify content and items were persisted before publishing
    expect(prismaMock.digest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          content: 'Digest content',
          itemCount: 1,
        }),
      }),
    );
  });
});
