import { Test, TestingModule } from '@nestjs/testing';
import { DigestRunnerService } from './digest-runner.service';
import { PrismaService } from '../prisma/prisma.service';
import { CurationService } from '../curation/curation.service';
import { SourceAdaptersService } from '../sources/source-adapters.service';
import { DiscordPublisherService } from '../delivery/discord-publisher.service';

describe('DigestRunnerService', () => {
  let service: DigestRunnerService;
  let prisma: {
    digest: {
      findUnique: jest.Mock;
      updateMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    newsItem: {
      findMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let curation: { curate: jest.Mock };
  let publisher: { format: jest.Mock; publish: jest.Mock };

  beforeEach(async () => {
    prisma = {
      digest: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      newsItem: {
        findMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    curation = { curate: jest.fn() };
    publisher = { format: jest.fn(), publish: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DigestRunnerService,
        { provide: PrismaService, useValue: prisma },
        { provide: CurationService, useValue: curation },
        { provide: SourceAdaptersService, useValue: {} },
        { provide: DiscordPublisherService, useValue: publisher },
      ],
    }).compile();

    service = module.get<DigestRunnerService>(DigestRunnerService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should skip run if digest is already PUBLISHED', async () => {
    prisma.digest.findUnique.mockResolvedValueOnce({ status: 'PUBLISHED' });

    const result = await service.run('manual');
    expect(result).toEqual({ status: 'skipped', reason: 'Digest already published for this IST date' });
    expect(prisma.digest.create).not.toHaveBeenCalled();
  });

  it('should skip run if digest status is already RUNNING in DB', async () => {
    prisma.digest.findUnique.mockResolvedValueOnce({ status: 'RUNNING' });

    const result = await service.run('manual');
    expect(result).toEqual({ status: 'skipped', reason: 'A digest run is already in progress' });
    expect(prisma.digest.create).not.toHaveBeenCalled();
  });

  it('should prevent concurrent runs when P2002 unique constraint is thrown on create', async () => {
    prisma.digest.findUnique
      .mockResolvedValueOnce(null) // initial findUnique
      .mockResolvedValueOnce(null); // findUnique after updateMany count 0
    prisma.digest.updateMany.mockResolvedValueOnce({ count: 0 });

    const p2002Error = { code: 'P2002' };
    prisma.digest.create.mockRejectedValueOnce(p2002Error);
    prisma.digest.findUnique.mockResolvedValueOnce({ status: 'RUNNING' }); // raced findUnique

    const result = await service.run('scheduled');
    expect(result).toEqual({ status: 'skipped', reason: 'A digest run is already in progress' });
  });
});
