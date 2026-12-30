import { EntityBase } from '../EntityBase.js';
import {
  Entity,
  ManyToOne,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { type Rel } from '@mikro-orm/core';
import { DiscordGuild } from './DiscordGuild.entity.js';

@Entity()
@Unique({
  properties: ['channelId', 'deletedAt'],
})
export class ChannelUrlSanitize extends EntityBase {
  constructor(channelId: string) {
    super();
    this.channelId = channelId;
  }

  @ManyToOne(() => DiscordGuild)
  server!: Rel<DiscordGuild>;

  /** Discord snowflake of the text channel (never a thread id). */
  @Property({ type: 'varchar', length: 50 })
  channelId!: string;
}
