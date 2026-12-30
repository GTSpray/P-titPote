import type { APIChannel } from 'discord-api-types/v10';
import { resolveSanitizeChannelId } from '../../../shared/sanitize/resolveSanitizeChannelId.js';

export async function sanitizeTargetChannelId(body: {
  channel_id?: string;
  channel?:
    | (Pick<APIChannel, 'type'> & {
        parent_id?: string | null;
      })
    | null;
}): Promise<string | undefined> {
  const channelId = body.channel_id;
  if (!channelId) {
    return undefined;
  }
  const channel = body.channel
    ? {
        type: body.channel.type,
        parent_id:
          'parent_id' in body.channel ? body.channel.parent_id : undefined,
      }
    : undefined;
  return resolveSanitizeChannelId(channelId, channel);
}
