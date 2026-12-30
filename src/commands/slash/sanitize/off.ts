import type { Response } from 'express';
import type { CommandHandlerOptions } from '../../commands.js';
import { t } from '../../../i18n/index.js';
import { ChannelUrlSanitize } from '../../../db/entities/ChannelUrlSanitize.entity.js';
import { sanitizeTargetChannelId } from './targetChannel.js';
import { sanitizeEphemeral, sanitizeError } from './reply.js';

export interface sanitizeOffCommandData {
  id: string;
  name: string;
  options: [sanitizeOffSubCommandData];
  type: number;
}

export type sanitizeOffSubCommandData = {
  name: 'off';
  options: [];
  type: number;
};

export const off = async ({
  req,
  res,
  dbServices,
}: CommandHandlerOptions<sanitizeOffCommandData>): Promise<Response | null> => {
  const guildId = req.body.guild_id;
  if (!dbServices || !guildId) {
    return null;
  }

  const channelId = await sanitizeTargetChannelId(req.body);
  if (!channelId) {
    return sanitizeError(res, t('errors.invalid'));
  }

  const em = dbServices.orm.em.fork();
  const existing = await em.findOne(ChannelUrlSanitize, {
    channelId,
    server: { guildId },
  });
  if (!existing) {
    return sanitizeError(res, t('sanitize.off.inactive'));
  }

  existing.deletedAt = new Date();
  await em.flush();

  return sanitizeEphemeral(res, t('sanitize.off.success'));
};
