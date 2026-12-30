import { Migration } from '@mikro-orm/migrations';

export class Migration20261229125600 extends Migration {
  override name = 'Migration20261229125600';

  override up(): void | Promise<void> {
    this.addSql(
      `create table \`channel_url_sanitize\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`deleted_at\` datetime not null, \`server_id\` varchar(36) not null, \`channel_id\` varchar(50) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`,
    );
    this.addSql(
      `alter table \`channel_url_sanitize\` add index \`channel_url_sanitize_server_id_index\` (\`server_id\`);`,
    );
    this.addSql(
      `alter table \`channel_url_sanitize\` add unique \`channel_url_sanitize_channel_id_deleted_at_unique\` (\`channel_id\`, \`deleted_at\`);`,
    );
    this.addSql(
      `alter table \`channel_url_sanitize\` add constraint \`channel_url_sanitize_server_id_foreign\` foreign key (\`server_id\`) references \`discord_guild\` (\`id\`);`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table \`channel_url_sanitize\` drop foreign key \`channel_url_sanitize_server_id_foreign\`;`,
    );
    this.addSql(`drop table if exists \`channel_url_sanitize\`;`);
  }
}
