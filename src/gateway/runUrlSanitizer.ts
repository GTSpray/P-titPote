import {
  MessageFlags,
  MessageType,
  Routes,
  type APIAttachment,
  type APIChannel,
  type APIMessage,
  type GatewayMessageCreateDispatchData,
  type GatewayMessageUpdateDispatchData,
} from 'discord-api-types/v10';
import type { EntityManager } from '@mikro-orm/core';
import type { RawFile } from 'discord.js';
import { logger } from '../logger.js';
import { discordapi } from '../utils/discordapi.js';
import { isThreadChannel } from '../utils/isThreadChannel.js';
import { assertBotCanPostInChannel } from '../utils/assertBotCanPostInChannel.js';
import { ChannelUrlSanitize } from '../db/entities/ChannelUrlSanitize.entity.js';
import { sanitizeMessageUrls } from '../shared/sanitize/sanitizeMessageUrls.js';
import {
  DISCORD_MESSAGE_CONTENT_MAX,
  SANITIZE_ATTACHMENT_MAX_BYTES,
  SANITIZE_ATTACHMENT_TIMEOUT_MS,
  SANITIZE_CHANNEL_CACHE_TTL_MS,
} from '../shared/sanitize/constants.js';
import type { DBServices } from '../db/db.js';

const SANITIZE_MESSAGE_TYPES = new Set<MessageType>([
  MessageType.Default,
  MessageType.Reply,
]);

type ChannelParentCacheEntry = {
  parentId: string | null;
  expiresAt: number;
};

const channelParentCache = new Map<string, ChannelParentCacheEntry>();

export function clearSanitizeChannelCache(): void {
  channelParentCache.clear();
}

type SanitizableMessage = Pick<
  APIMessage,
  'id' | 'channel_id' | 'content' | 'author' | 'type' | 'attachments' | 'flags'
> & {
  guild_id?: string;
  webhook_id?: string;
  poll?: unknown;
  components?: unknown[];
  sticker_items?: { id: string }[];
  message_reference?: APIMessage['message_reference'];
};

const citationFor = (authorId: string): string => `\n-# <@${authorId}>`;

const isSkippableMessage = (message: SanitizableMessage): boolean => {
  if (!message.guild_id) {
    return true;
  }
  if (!message.content) {
    return true;
  }
  if (message.author?.bot || message.webhook_id) {
    return true;
  }
  if (message.author == null) {
    return true;
  }
  if (!SANITIZE_MESSAGE_TYPES.has(message.type)) {
    return true;
  }
  if (message.poll) {
    return true;
  }
  if ((message.components?.length ?? 0) > 0) {
    return true;
  }
  const flags = message.flags ?? 0;
  if (
    (flags & MessageFlags.IsVoiceMessage) === MessageFlags.IsVoiceMessage ||
    (flags & MessageFlags.HasSnapshot) === MessageFlags.HasSnapshot
  ) {
    return true;
  }
  return false;
};

async function channelHasSanitizeEnabled(
  em: EntityManager,
  channelId: string,
): Promise<boolean> {
  return (await em.findOne(ChannelUrlSanitize, { channelId })) !== null;
}

async function threadParentId(channelId: string): Promise<string | null> {
  const cached = channelParentCache.get(channelId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.parentId;
  }

  const channel = (await discordapi.get(
    Routes.channel(channelId),
  )) as APIChannel;
  const parentId =
    isThreadChannel(channel) && 'parent_id' in channel && channel.parent_id
      ? channel.parent_id
      : null;
  channelParentCache.set(channelId, {
    parentId,
    expiresAt: Date.now() + SANITIZE_CHANNEL_CACHE_TTL_MS,
  });
  return parentId;
}

async function isSanitizeEnabledForChannel(
  em: EntityManager,
  channelId: string,
): Promise<boolean> {
  if (await channelHasSanitizeEnabled(em, channelId)) {
    return true;
  }

  try {
    const parentId = await threadParentId(channelId);
    if (!parentId) {
      return false;
    }
    return channelHasSanitizeEnabled(em, parentId);
  } catch (err) {
    logger.warn('url sanitize channel lookup failed', { channelId, err });
    return false;
  }
}

async function downloadAttachments(
  attachments: APIAttachment[],
): Promise<RawFile[]> {
  const files: RawFile[] = [];
  for (const attachment of attachments) {
    if (attachment.size > SANITIZE_ATTACHMENT_MAX_BYTES) {
      throw new Error('attachment too large');
    }
    const response = await fetch(attachment.url, {
      signal: AbortSignal.timeout(SANITIZE_ATTACHMENT_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`attachment download failed: ${response.status}`);
    }
    const data = Buffer.from(await response.arrayBuffer());
    if (data.byteLength > SANITIZE_ATTACHMENT_MAX_BYTES) {
      throw new Error('attachment too large');
    }
    files.push({
      name: attachment.filename,
      data,
    });
  }
  return files;
}

async function hydrateMessage(
  event: GatewayMessageUpdateDispatchData,
): Promise<SanitizableMessage | null> {
  if (!event.content || !event.channel_id || !event.id) {
    return null;
  }
  if (
    event.guild_id &&
    event.author &&
    event.type !== undefined &&
    event.attachments
  ) {
    return event as SanitizableMessage;
  }

  try {
    return (await discordapi.get(
      Routes.channelMessage(event.channel_id, event.id),
    )) as APIMessage;
  } catch (err) {
    logger.warn('url sanitize message fetch failed', {
      channelId: event.channel_id,
      messageId: event.id,
      err,
    });
    return null;
  }
}

export async function runUrlSanitizer(
  dbServices: DBServices,
  message: SanitizableMessage,
): Promise<void> {
  if (isSkippableMessage(message) || !message.guild_id || !message.author) {
    return;
  }

  const sanitized = sanitizeMessageUrls(message.content);
  if (!sanitized.changed) {
    return;
  }

  const content = `${sanitized.text}${citationFor(message.author.id)}`;
  if (content.length > DISCORD_MESSAGE_CONTENT_MAX) {
    logger.info('url sanitize skipped: content exceeds Discord limit', {
      guildId: message.guild_id,
      channelId: message.channel_id,
      messageId: message.id,
    });
    return;
  }

  const em = dbServices.orm.em.fork();
  if (!(await isSanitizeEnabledForChannel(em, message.channel_id))) {
    return;
  }

  const attachments = message.attachments ?? [];
  try {
    await assertBotCanPostInChannel(message.guild_id, message.channel_id, {
      manageMessages: true,
      attachFiles: attachments.length > 0,
    });
  } catch (err) {
    logger.warn('url sanitize skipped: missing bot permissions', {
      guildId: message.guild_id,
      channelId: message.channel_id,
      messageId: message.id,
      err,
    });
    return;
  }

  let files: RawFile[] = [];
  if (attachments.length > 0) {
    try {
      files = await downloadAttachments(attachments);
    } catch (err) {
      logger.warn('url sanitize skipped: attachment copy failed', {
        guildId: message.guild_id,
        channelId: message.channel_id,
        messageId: message.id,
        err,
      });
      return;
    }
  }

  const stickerIds = message.sticker_items?.map((sticker) => sticker.id);
  const body: Record<string, unknown> = {
    content,
    allowed_mentions: { parse: [] },
  };
  if (stickerIds && stickerIds.length > 0) {
    body.sticker_ids = stickerIds;
  }
  if (
    message.type === MessageType.Reply &&
    message.message_reference?.message_id
  ) {
    body.message_reference = {
      message_id: message.message_reference.message_id,
      channel_id: message.message_reference.channel_id,
      guild_id: message.message_reference.guild_id,
      fail_if_not_exists: false,
    };
  }

  try {
    await discordapi.post(Routes.channelMessages(message.channel_id), {
      body,
      files: files.length > 0 ? files : undefined,
    });
  } catch (err) {
    logger.error('url sanitize post failed', {
      guildId: message.guild_id,
      channelId: message.channel_id,
      messageId: message.id,
      err,
    });
    return;
  }

  try {
    await discordapi.delete(
      Routes.channelMessage(message.channel_id, message.id),
    );
  } catch (err) {
    logger.error('url sanitize original delete failed', {
      guildId: message.guild_id,
      channelId: message.channel_id,
      messageId: message.id,
      err,
    });
  }
}

export async function runUrlSanitizerOnCreate(
  dbServices: DBServices,
  event: GatewayMessageCreateDispatchData,
): Promise<void> {
  await runUrlSanitizer(dbServices, event);
}

export async function runUrlSanitizerOnUpdate(
  dbServices: DBServices,
  event: GatewayMessageUpdateDispatchData,
): Promise<void> {
  const message = await hydrateMessage(event);
  if (!message) {
    return;
  }
  await runUrlSanitizer(dbServices, message);
}
