import type { Response } from 'express';
import type { CommandHandlerOptions } from '../../commands.js';
import { t } from '../../../i18n/index.js';
import { ChannelUrlSanitize } from '../../../db/entities/ChannelUrlSanitize.entity.js';
import { sanitizeEphemeral, sanitizeError } from './reply.js';

export interface sanitizeLsCommandData {
  id: string;
  name: string;
  options: [sanitizeLsSubCommandData];
  type: number;
}

export type sanitizeLsSubCommandData = {
  name: 'ls';
  options: [];
  type: number;
};

export const ls = async ({
  req,
  res,
  dbServices,
}: CommandHandlerOptions<sanitizeLsCommandData>): Promise<Response | null> => {
  const guildId = req.body.guild_id;
  if (!dbServices || !guildId) {
    return null;
  }

  const em = dbServices.orm.em.fork();
  const rows = await em.findAll(ChannelUrlSanitize, {
    where: { server: { guildId } },
    orderBy: { channelId: 'asc' },
  });

  if (rows.length === 0) {
    return sanitizeError(res, t('sanitize.ls.empty'));
  }

  return sanitizeEphemeral(
    res,
    t('sanitize.ls.list', {
      channels: rows.map((row) => `<#${row.channelId}>`).join('\n'),
    }),
  );
};
