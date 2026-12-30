import { ChannelType, MessageType, Routes } from 'discord-api-types/v10';
import { REST } from 'discord.js';
import { initORM } from '../../initORM.js';
import { DiscordGuild } from '../../../src/db/entities/DiscordGuild.entity.js';
import { ChannelUrlSanitize } from '../../../src/db/entities/ChannelUrlSanitize.entity.js';
import {
  clearSanitizeChannelCache,
  runUrlSanitizer,
} from '../../../src/gateway/runUrlSanitizer.js';
import * as assertBotCanPostInChannelModule from '../../../src/utils/assertBotCanPostInChannel.js';
import { DiscrodRESTMock, DiscrodRESTMockVerb } from '../../mocks/discordjs.js';
import { randomDiscordId19 } from '../../mocks/discord-api/utils.js';
import { logger } from '../../../src/logger.js';

const trackedContent =
  'voir https://example.com/article?utm_source=newsletter&id=123';
const cleanedContent = 'voir https://example.com/article?id=123';

describe('runUrlSanitizer', () => {
  let guildId: string;
  let channelId: string;
  let messageId: string;
  let authorId: string;
  let postSpy: ReturnType<typeof vi.spyOn>;
  let deleteSpy: ReturnType<typeof vi.spyOn>;
  let permissionSpy: ReturnType<typeof vi.spyOn>;

  const persistEnabledChannel = async (
    targetChannelId: string,
    targetGuildId = guildId,
  ) => {
    const { orm } = await initORM();
    const em = orm.em.fork();
    const guild = new DiscordGuild(targetGuildId);
    const row = new ChannelUrlSanitize(targetChannelId);
    row.server = guild;
    em.persist(guild);
    em.persist(row);
    await em.flush();
  };

  const message = (overrides: object = {}) =>
    ({
      id: messageId,
      channel_id: channelId,
      guild_id: guildId,
      content: trackedContent,
      type: MessageType.Default,
      author: { id: authorId, bot: false, username: 'alex' },
      attachments: [],
      ...overrides,
    }) as any;

  beforeEach(async () => {
    clearSanitizeChannelCache();
    vi.clearAllMocks();
    guildId = randomDiscordId19();
    channelId = randomDiscordId19();
    messageId = randomDiscordId19();
    authorId = randomDiscordId19();
    postSpy = vi.spyOn(REST.prototype, 'post');
    deleteSpy = vi.spyOn(REST.prototype, 'delete');
    permissionSpy = vi
      .spyOn(assertBotCanPostInChannelModule, 'assertBotCanPostInChannel')
      .mockResolvedValue(undefined);

    DiscrodRESTMock.register(
      {
        verb: DiscrodRESTMockVerb.post,
        fullRoute: Routes.channelMessages(channelId),
      },
      { id: randomDiscordId19() },
    );
    DiscrodRESTMock.register(
      {
        verb: DiscrodRESTMockVerb.delete,
        fullRoute: Routes.channelMessage(channelId, messageId),
      },
      undefined,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reposts cleaned content with an author citation then deletes the original', async () => {
    await persistEnabledChannel(channelId);

    await runUrlSanitizer(await initORM(), message());

    expect(permissionSpy).toHaveBeenCalledWith(guildId, channelId, {
      manageMessages: true,
      attachFiles: false,
    });
    expect(postSpy).toHaveBeenCalledExactlyOnceWith(
      Routes.channelMessages(channelId),
      expect.objectContaining({
        body: expect.objectContaining({
          content: `${cleanedContent}\n-# <@${authorId}>`,
          allowed_mentions: { parse: [] },
        }),
      }),
    );
    expect(deleteSpy).toHaveBeenCalledExactlyOnceWith(
      Routes.channelMessage(channelId, messageId),
    );
  });

  it.each([
    ['a bot author', { author: { id: '1', bot: true, username: 'bot' } }],
    ['a webhook', { webhook_id: randomDiscordId19() }],
    ['empty content', { content: '' }],
    ['a slash-command reply', { type: MessageType.ChatInputCommand }],
  ])('skips %s', async (_label, overrides) => {
    await persistEnabledChannel(channelId);

    await runUrlSanitizer(await initORM(), message(overrides));

    expect(postSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('skips channels where the sanitizer is off', async () => {
    DiscrodRESTMock.register(
      { verb: DiscrodRESTMockVerb.get, fullRoute: Routes.channel(channelId) },
      { id: channelId, type: ChannelType.GuildText, guild_id: guildId },
    );

    await runUrlSanitizer(await initORM(), message());

    expect(postSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('sanitizes a thread when the parent channel is enabled', async () => {
    const threadId = randomDiscordId19();
    await persistEnabledChannel(channelId);
    DiscrodRESTMock.register(
      { verb: DiscrodRESTMockVerb.get, fullRoute: Routes.channel(threadId) },
      {
        id: threadId,
        type: ChannelType.PublicThread,
        parent_id: channelId,
        guild_id: guildId,
      },
    );
    DiscrodRESTMock.register(
      {
        verb: DiscrodRESTMockVerb.post,
        fullRoute: Routes.channelMessages(threadId),
      },
      { id: randomDiscordId19() },
    );
    DiscrodRESTMock.register(
      {
        verb: DiscrodRESTMockVerb.delete,
        fullRoute: Routes.channelMessage(threadId, messageId),
      },
      undefined,
    );

    await runUrlSanitizer(await initORM(), message({ channel_id: threadId }));

    expect(postSpy).toHaveBeenCalledWith(
      Routes.channelMessages(threadId),
      expect.anything(),
    );
    expect(deleteSpy).toHaveBeenCalledWith(
      Routes.channelMessage(threadId, messageId),
    );
  });

  it('does not delete the original when posting fails', async () => {
    await persistEnabledChannel(channelId);
    postSpy.mockRejectedValueOnce(new Error('discord down'));

    await runUrlSanitizer(await initORM(), message());

    expect(deleteSpy).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      'url sanitize post failed',
      expect.objectContaining({ messageId }),
    );
  });

  it('does not post when the bot lacks permissions', async () => {
    await persistEnabledChannel(channelId);
    permissionSpy.mockRejectedValueOnce(new Error('missing permissions'));

    await runUrlSanitizer(await initORM(), message());

    expect(postSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('copies attachments before deleting the original', async () => {
    await persistEnabledChannel(channelId);
    const attachmentUrl = 'https://cdn.discordapp.com/attachments/1/2/pic.png';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      }),
    );

    await runUrlSanitizer(
      await initORM(),
      message({
        attachments: [
          {
            id: randomDiscordId19(),
            filename: 'pic.png',
            size: 3,
            url: attachmentUrl,
            proxy_url: attachmentUrl,
          },
        ],
      }),
    );

    expect(permissionSpy).toHaveBeenCalledWith(guildId, channelId, {
      manageMessages: true,
      attachFiles: true,
    });
    expect(postSpy).toHaveBeenCalledWith(
      Routes.channelMessages(channelId),
      expect.objectContaining({
        files: [expect.objectContaining({ name: 'pic.png' })],
      }),
    );
    expect(deleteSpy).toHaveBeenCalledOnce();
  });

  it('keeps the original when an attachment cannot be copied', async () => {
    await persistEnabledChannel(channelId);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    await runUrlSanitizer(
      await initORM(),
      message({
        attachments: [
          {
            id: randomDiscordId19(),
            filename: 'pic.png',
            size: 3,
            url: 'https://cdn.discordapp.com/missing.png',
            proxy_url: 'https://cdn.discordapp.com/missing.png',
          },
        ],
      }),
    );

    expect(postSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });
});
