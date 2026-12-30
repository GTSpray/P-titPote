import { EntityBase } from '../EntityBase.js';
import {
  Entity,
  OneToMany,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Collection } from '@mikro-orm/core';
import { MessageAliased } from './MessageAliased.entity.js';
import { Poll } from './Poll.entity.js';
import { GuildTrigger } from './GuildTrigger.entity.js';
import { ThreadRemind } from './ThreadRemind.entity.js';
import { ChannelUrlSanitize } from './ChannelUrlSanitize.entity.js';

@Entity()
@Unique({
  properties: ['guildId', 'deletedAt'],
})
export class DiscordGuild extends EntityBase {
  constructor(guildId: string) {
    super();
    this.guildId = guildId;
  }

  @Property({ type: 'varchar', length: 50 })
  guildId: string;

  @OneToMany(() => MessageAliased, (msg) => msg.server)
  messageAliaseds: Collection<MessageAliased> = new Collection<MessageAliased>(
    this,
  );

  @OneToMany(() => Poll, (poll) => poll.server)
  polls: Collection<Poll> = new Collection<Poll>(this);

  @OneToMany(() => GuildTrigger, (trigger) => trigger.server)
  triggers: Collection<GuildTrigger> = new Collection<GuildTrigger>(this);
  @OneToMany(() => ThreadRemind, (remind) => remind.server)
  threadReminds: Collection<ThreadRemind> = new Collection<ThreadRemind>(this);

  @OneToMany(() => ChannelUrlSanitize, (sanitize) => sanitize.server)
  channelUrlSanitizes: Collection<ChannelUrlSanitize> =
    new Collection<ChannelUrlSanitize>(this);
}
