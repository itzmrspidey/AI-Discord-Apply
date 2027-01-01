import { ConfigService } from '@nestjs/config';
import { DiscordPublisherService } from './discord-publisher.service';

describe('DiscordPublisherService message splitting', () => {
  const limit = 1900;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async () => new Response('{}', { status: 200 }));
  });

  afterEach(() => fetchSpy.mockRestore());

  async function publish(content: string): Promise<string[]> {
    const config = new ConfigService({ DISCORD_WEBHOOK_URL: 'https://discord.test/webhook' });
    await new DiscordPublisherService(config).publish(content);
    return fetchSpy.mock.calls.map((call: Parameters<typeof fetch>) => {
      const body: { content: string } = JSON.parse(String(call[1]?.body));
      return body.content;
    });
  }

  it('splits at the last line break, even when a later space fits', async () => {
    const first = 'a'.repeat(1000);
    const second = `${'b'.repeat(500)} ${'c'.repeat(500)}`;

    await expect(publish(`${first}\n${second}`)).resolves.toEqual([first, second]);
  });

  it('splits at the last space without cutting a link', async () => {
    const first = 'a'.repeat(1880);
    const link = 'https://example.com/a/rather/long/path';

    await expect(publish(`${first} ${link}`)).resolves.toEqual([first, link]);
  });

  it('keeps every word and stays within the limit', async () => {
    const words = Array.from({ length: 1000 }, (_, index) => `word${index}`);

    const messages = await publish(words.join(' '));

    expect(messages.every((message) => message.length > 0 && message.length <= limit)).toBe(true);
    expect(messages.join(' ').split(' ')).toEqual(words);
  });

  it('cuts at the exact limit when there is no line break or space', async () => {
    await expect(publish('a'.repeat(limit + 10))).resolves.toEqual(['a'.repeat(limit), 'a'.repeat(10)]);
  });

  it('does not create an empty message when a break falls at the limit', async () => {
    const word = 'a'.repeat(limit);

    await expect(publish(`${word}  \n`)).resolves.toEqual([word]);
  });
});
