import { Routes, type APIChannel } from 'discord-api-types/v10';
import { discordapi } from '../../utils/discordapi.js';
import { isThreadChannel } from '../../utils/isThreadChannel.js';

export type SanitizeChannelHint = {
  type: APIChannel['type'];
  parent_id?: string | null;
};

/**
 * Sanitizer opt-in is stored on the parent text channel. Threads inherit it.
 */
export async function resolveSanitizeChannelId(
  channelId: string,
  channel?: SanitizeChannelHint | null,
): Promise<string> {
  if (channel && isThreadChannel(channel) && channel.parent_id) {
    return channel.parent_id;
  }
  if (channel && !isThreadChannel(channel)) {
    return channelId;
  }

  const fetched = (await discordapi.get(
    Routes.channel(channelId),
  )) as APIChannel;
  if (isThreadChannel(fetched) && 'parent_id' in fetched && fetched.parent_id) {
    return fetched.parent_id;
  }
  return channelId;
}
