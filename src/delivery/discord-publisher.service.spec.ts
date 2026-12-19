import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { DiscordPublisherService } from './discord-publisher.service';

describe('DiscordPublisherService', () => {
  let service: DiscordPublisherService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DiscordPublisherService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => (key === 'DISCORD_WEBHOOK_URL' ? 'https://discord.com/api/webhooks/test' : undefined),
          },
        },
      ],
    }).compile();

    service = module.get<DiscordPublisherService>(DiscordPublisherService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should chunk content correctly', () => {
    const longText = 'a'.repeat(2500);
    const chunks = service.getChunks(longText, 1000);
    expect(chunks.length).toBeGreaterThan(1);
  });
});
