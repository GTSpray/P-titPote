import type { Response } from 'express';
import type { CommandHandlerOptions } from '../../commands.js';
import { t } from '../../../i18n/index.js';
import { findOrCreateGuild } from '../../../db/services/discordGuild.service.js';
import { ChannelUrlSanitize } from '../../../db/entities/ChannelUrlSanitize.entity.js';
import { sanitizeTargetChannelId } from './targetChannel.js';
import { sanitizeEphemeral, sanitizeError } from './reply.js';

export interface sanitizeOnCommandData {
  id: string;
  name: string;
  options: [sanitizeOnSubCommandData];
  type: number;
}

export type sanitizeOnSubCommandData = {
  name: 'on';
  options: [];
  type: number;
};

export const on = async ({
  req,
  res,
  dbServices,
}: CommandHandlerOptions<sanitizeOnCommandData>): Promise<Response | null> => {
  const guildId = req.body.guild_id;
  if (!dbServices || !guildId) {
    return null;
  }

  const channelId = await sanitizeTargetChannelId(req.body);
  if (!channelId) {
    return sanitizeError(res, t('errors.invalid'));
  }

  const em = dbServices.orm.em.fork();
  const existing = await em.findOne(ChannelUrlSanitize, { channelId });
  if (existing) {
    return sanitizeError(res, t('sanitize.on.already'));
  }

  const guild = await findOrCreateGuild(em, guildId);
  const row = new ChannelUrlSanitize(channelId);
  row.server = guild;
  em.persist(row);
  await em.flush();

  return sanitizeEphemeral(res, t('sanitize.on.success'));
};
