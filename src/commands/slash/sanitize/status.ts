import type { Response } from 'express';
import type { CommandHandlerOptions } from '../../commands.js';
import { t } from '../../../i18n/index.js';
import { ChannelUrlSanitize } from '../../../db/entities/ChannelUrlSanitize.entity.js';
import { sanitizeTargetChannelId } from './targetChannel.js';
import { sanitizeEphemeral, sanitizeError } from './reply.js';

export interface sanitizeStatusCommandData {
  id: string;
  name: string;
  options: [sanitizeStatusSubCommandData];
  type: number;
}

export type sanitizeStatusSubCommandData = {
  name: 'status';
  options: [];
  type: number;
};

export const status = async ({
  req,
  res,
  dbServices,
}: CommandHandlerOptions<sanitizeStatusCommandData>): Promise<Response | null> => {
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

  return sanitizeEphemeral(
    res,
    existing ? t('sanitize.status.active') : t('sanitize.status.inactive'),
  );
};
