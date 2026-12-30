import { ChannelType, Routes } from 'discord-api-types/v10';
import { resolveSanitizeChannelId } from '../../../../src/shared/sanitize/resolveSanitizeChannelId.js';
import {
  DiscrodRESTMock,
  DiscrodRESTMockVerb,
} from '../../../mocks/discordjs.js';
import { randomDiscordId19 } from '../../../mocks/discord-api/utils.js';

describe('resolveSanitizeChannelId', () => {
  it('returns the channel id for a text channel hint', async () => {
    const channelId = randomDiscordId19();
    await expect(
      resolveSanitizeChannelId(channelId, { type: ChannelType.GuildText }),
    ).resolves.toBe(channelId);
  });

  it('returns the parent id for a thread hint', async () => {
    const threadId = randomDiscordId19();
    const parentId = randomDiscordId19();
    await expect(
      resolveSanitizeChannelId(threadId, {
        type: ChannelType.PublicThread,
        parent_id: parentId,
      }),
    ).resolves.toBe(parentId);
  });

  it('fetches the channel when the hint is missing', async () => {
    const threadId = randomDiscordId19();
    const parentId = randomDiscordId19();
    DiscrodRESTMock.register(
      { verb: DiscrodRESTMockVerb.get, fullRoute: Routes.channel(threadId) },
      {
        id: threadId,
        type: ChannelType.PublicThread,
        parent_id: parentId,
      },
    );

    await expect(resolveSanitizeChannelId(threadId)).resolves.toBe(parentId);
  });
});
