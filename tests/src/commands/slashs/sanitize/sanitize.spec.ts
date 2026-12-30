import { sanitize } from '../../../../../src/commands/slash/sanitize/index.js';
import {
  ApplicationIntegrationType,
  ChannelType,
  InteractionContextType,
  InteractionResponseType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord-api-types/v10';
import { getInteractionCommandHttpMock } from '../../../../mocks/getInteractionHttpMock.js';
import { interactionBodyChannel } from '../../../../mocks/interactionBodyChannel.js';
import { randomDiscordId19 } from '../../../../mocks/discord-api/utils.js';
import { initORM } from '../../../../initORM.js';
import {
  admin_permissions,
  default_member_permissions,
} from '../../../../mocks/discord-api/rolePermission.js';
import { t } from '../../../../../src/i18n/index.js';
import { ChannelUrlSanitize } from '../../../../../src/db/entities/ChannelUrlSanitize.entity.js';

const subcommandData = (name: 'on' | 'off' | 'status' | 'ls') => ({
  id: randomDiscordId19(),
  name: 'sanitize',
  options: [{ name, options: [], type: 1 }],
  type: 1,
});

describe('/sanitize', () => {
  it('should declare a guild-only slash command with subcommands', () => {
    const json = sanitize.builder.setName('sanitize').toJSON();
    expect(json).toMatchObject({
      description: t('sanitize.description'),
      contexts: [InteractionContextType.Guild],
      integration_types: [ApplicationIntegrationType.GuildInstall],
      default_member_permissions: `${Number(PermissionFlagsBits.SendMessages)}`,
    });
    expect(json.options).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'on' }),
        expect.objectContaining({ name: 'off' }),
        expect.objectContaining({ name: 'status' }),
        expect.objectContaining({ name: 'ls' }),
      ]),
    );
  });

  it('refuses non-moderators', async () => {
    const { req, res } = getInteractionCommandHttpMock({
      data: subcommandData('on'),
      permissions: default_member_permissions,
    });
    const response = await sanitize.handler({
      req,
      res,
      dbServices: await initORM(),
    } as any);

    expect(response).toMeetApiResponse(200, {
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        flags: MessageFlags.Ephemeral,
        content: t('common.notAllowed'),
      },
    });
  });

  describe('moderator flow', () => {
    let guildId: string;
    let channelId: string;

    const run = async (
      name: 'on' | 'off' | 'status' | 'ls',
      overrides: { threadParentId?: string } = {},
    ) => {
      const { req, res } = getInteractionCommandHttpMock({
        data: subcommandData(name),
        permissions: admin_permissions,
        guild_id: guildId,
      });
      req.body.channel_id = channelId;
      if (req.body.channel) {
        req.body.channel.id = channelId;
      }
      if (overrides.threadParentId) {
        const channel = interactionBodyChannel(req) as {
          type: ChannelType;
          parent_id?: string;
        };
        channel.type = ChannelType.PublicThread;
        channel.parent_id = overrides.threadParentId;
      }
      return sanitize.handler({
        req,
        res,
        dbServices: await initORM(),
      } as any);
    };

    beforeEach(() => {
      guildId = randomDiscordId19();
      channelId = randomDiscordId19();
    });

    it('enables the sanitizer on the current channel', async () => {
      const response = await run('on');
      expect(response).toMeetApiResponse(200, {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          flags: MessageFlags.Ephemeral,
          content: t('sanitize.on.success'),
        },
      });

      const { orm } = await initORM();
      expect(
        await orm.em.fork().findOne(ChannelUrlSanitize, { channelId }),
      ).not.toBeNull();
    });

    it('stores the parent channel when enabled from a thread', async () => {
      const parentId = randomDiscordId19();
      await run('on', { threadParentId: parentId });

      const { orm } = await initORM();
      const em = orm.em.fork();
      expect(
        await em.findOne(ChannelUrlSanitize, { channelId: parentId }),
      ).not.toBeNull();
      expect(await em.findOne(ChannelUrlSanitize, { channelId })).toBeNull();
    });

    it('reports status and lists enabled channels', async () => {
      await run('on');

      expect(await run('status')).toMeetApiResponse(200, {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          flags: MessageFlags.Ephemeral,
          content: t('sanitize.status.active'),
        },
      });

      expect(await run('ls')).toMeetApiResponse(200, {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          flags: MessageFlags.Ephemeral,
          content: t('sanitize.ls.list', { channels: `<#${channelId}>` }),
        },
      });
    });

    it('disables the sanitizer on the current channel', async () => {
      await run('on');
      expect(await run('off')).toMeetApiResponse(200, {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          flags: MessageFlags.Ephemeral,
          content: t('sanitize.off.success'),
        },
      });

      const { orm } = await initORM();
      expect(
        await orm.em.fork().findOne(ChannelUrlSanitize, { channelId }),
      ).toBeNull();
    });
  });
});
