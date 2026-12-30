import { Collection } from '@mikro-orm/core';
import { DiscordGuild } from '../../src/db/entities/DiscordGuild.entity.js';
import { MessageAliased } from '../../src/db/entities/MessageAliased.entity.js';
import { Poll } from '../../src/db/entities/Poll.entity.js';
import { GuildTrigger } from '../../src/db/entities/GuildTrigger.entity.js';
import { ThreadRemind } from '../../src/db/entities/ThreadRemind.entity.js';
import { ChannelUrlSanitize } from '../../src/db/entities/ChannelUrlSanitize.entity.js';

export const expectedDiscordGuild = (
  opts: Partial<DiscordGuild>,
): DiscordGuild => {
  return {
    createdAt: expect.any(Date),
    updatedAt: expect.any(Date),
    deletedAt: expect.any(Date),
    guildId: expect.any(String),
    id: expect.any(String),
    messageAliaseds: expect.any(Collection<MessageAliased>),
    polls: expect.any(Collection<Poll>),
    triggers: expect.any(Collection<GuildTrigger>),
    threadReminds: expect.any(Collection<ThreadRemind>),
    channelUrlSanitizes: expect.any(Collection<ChannelUrlSanitize>),
    ...opts,
  };
};
