import 'dotenv/config';
import {
  type Options,
  MariaDbDriver,
  DefaultLogger,
  type LogContext,
  type LoggerNamespace,
  defineConfig,
} from '@mikro-orm/mariadb';
import { Migrator } from '@mikro-orm/migrations';
import { logger } from './logger.js';
import { DiscordGuild } from './db/entities/DiscordGuild.entity.js';
import { MessageAliased } from './db/entities/MessageAliased.entity.js';
import { Poll } from './db/entities/Poll.entity.js';
import { PollChoice } from './db/entities/PollChoice.entity.js';
import { PollStep } from './db/entities/PollStep.entity.js';
import { PollResp } from './db/entities/PollResp.entity.js';
import { GuildTrigger } from './db/entities/GuildTrigger.entity.js';
import { TriggerMessage } from './db/entities/TriggerMessage.entity.js';
import { TriggerRole } from './db/entities/TriggerRole.entity.js';
import { ThreadRemind } from './db/entities/ThreadRemind.entity.js';
import { ChannelUrlSanitize } from './db/entities/ChannelUrlSanitize.entity.js';

class CustomLogger extends DefaultLogger {
  override logQuery(context: { query: string } & LogContext): void {
    logger.info('new sql query', {
      context,
    });
  }
  override log(
    namespace: LoggerNamespace,
    message: string,
    context?: LogContext,
  ) {
    switch (context?.level) {
      case 'error':
        logger.error(message, { context });
        break;
      case 'info':
        logger.info(message, { context });
        break;
      case 'warning':
        logger.warn(message, { context });
        break;
      default:
        logger.debug(message, { namespace, context });
        break;
    }
  }
}

const config: Options = defineConfig({
  driver: MariaDbDriver,
  dbName: process.env.MARIADB_DATABASE,
  host: process.env.DB_HOST,
  user: process.env.MARIADB_USER,
  password: process.env.MARIADB_PASSWORD,
  port: parseInt(process.env.MARIADB_TCP_PORT ?? '0', 10),
  entities: [
    DiscordGuild,
    MessageAliased,
    Poll,
    PollChoice,
    PollStep,
    PollResp,
    GuildTrigger,
    TriggerMessage,
    TriggerRole,
    ThreadRemind,
    ChannelUrlSanitize,
  ],
  debug: true,
  loggerFactory: (options) => new CustomLogger(options),
  dynamicImportProvider: (id) => import(id),
  extensions: [Migrator],
  migrations: {
    path: 'dist/src/migrations',
    transactional: false,
  },
});

export default config;
