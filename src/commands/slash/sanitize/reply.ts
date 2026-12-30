import { InteractionResponseType, MessageFlags } from 'discord-api-types/v10';
import type { Response } from 'express';
import { errorPayload } from '../../commonMessages.js';

export const sanitizeEphemeral = (res: Response, content: string) =>
  res.json({
    type: InteractionResponseType.ChannelMessageWithSource,
    data: {
      flags: MessageFlags.Ephemeral,
      content,
    },
  });

export const sanitizeError = (res: Response, content: string) =>
  res.json(errorPayload(content));
