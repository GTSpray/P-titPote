import * as z from 'zod';
import { assertInteractionUserIsModerator } from '../../assert/assertInteractionUserIsModerator.js';
import {
  type CommandHandlerOptions,
  type SlashCommandDeclaration,
} from '../../commands.js';
import {
  ApplicationIntegrationType,
  InteractionContextType,
  PermissionFlagsBits,
} from 'discord-api-types/v10';
import { SlashCommandBuilder } from 'discord.js';
import type { Response } from 'express';
import { logger } from '../../../logger.js';
import { notAllowed } from '../../commonMessages.js';
import { t } from '../../../i18n/index.js';
import { type sanitizeOnCommandData, on } from './on.js';
import { type sanitizeOffCommandData, off } from './off.js';
import { type sanitizeStatusCommandData, status } from './status.js';
import { type sanitizeLsCommandData, ls } from './ls.js';

const builder = new SlashCommandBuilder()
  .setDescription(t('sanitize.description'))
  .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages)
  .setContexts(InteractionContextType.Guild)
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
  .addSubcommand((subcommand) =>
    subcommand.setName('on').setDescription(t('sanitize.sub.on.description')),
  )
  .addSubcommand((subcommand) =>
    subcommand.setName('off').setDescription(t('sanitize.sub.off.description')),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName('status')
      .setDescription(t('sanitize.sub.status.description')),
  )
  .addSubcommand((subcommand) =>
    subcommand.setName('ls').setDescription(t('sanitize.sub.ls.description')),
  );

const ValidCommandPayload = z.object({
  id: z.any(),
  name: z.string(),
  options: z
    .array(
      z.object({
        name: z.string(),
      }),
    )
    .min(1),
});

export type sanitizeDataOpts =
  | sanitizeOnCommandData
  | sanitizeOffCommandData
  | sanitizeStatusCommandData
  | sanitizeLsCommandData;

export const sanitize: SlashCommandDeclaration<sanitizeDataOpts> = {
  builder,
  handler: async function (handlerOpts) {
    const { req, res } = handlerOpts;

    try {
      assertInteractionUserIsModerator(req.body);
    } catch (error) {
      logger.error(error);
      return res.json(notAllowed());
    }

    const command = ValidCommandPayload.safeParse(req.body.data);

    if (!command.success) {
      const issues = command.error.issues;
      logger.debug('zod errors', { issues });
      return res
        .status(400)
        .json({ error: t('errors.invalidCommandPayload'), issues });
    }

    const [subcommand] = command.data.options;
    let result: Response | null;
    switch (subcommand.name) {
      case 'on':
        result = await on(
          handlerOpts as CommandHandlerOptions<sanitizeOnCommandData>,
        );
        break;
      case 'off':
        result = await off(
          handlerOpts as CommandHandlerOptions<sanitizeOffCommandData>,
        );
        break;
      case 'status':
        result = await status(
          handlerOpts as CommandHandlerOptions<sanitizeStatusCommandData>,
        );
        break;
      case 'ls':
        result = await ls(
          handlerOpts as CommandHandlerOptions<sanitizeLsCommandData>,
        );
        break;
      default:
        result = res.status(400).json({
          error: t('errors.invalidSubcommand'),
          context: {
            subcommandName: subcommand.name,
          },
        });
        break;
    }

    return (
      result ??
      res.status(500).json({
        error: t('errors.unmetResult'),
      })
    );
  },
};
