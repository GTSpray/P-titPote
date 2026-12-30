# URL sanitizer

The `/sanitize` command stores a per-channel opt-in. The gateway then rewrites
tracked URLs in member messages.

## Intent

Some channels exist to share links; others exist to talk. Sanitizing every
channel on a guild would strip campaign URLs people meant to keep. Moderators
enable the feature only on discussion channels.

Discord cannot edit another member's message. The bot therefore posts a cleaned
copy as itself, cites the original author, then deletes the original.

## Command shape

`src/commands/slash/sanitize/index.ts` declares `/sanitize` with subcommands
`on`, `off`, `status`, and `ls`. The handler requires guild scope and
`assertInteractionUserIsModerator`. Replies are ephemeral.

The target channel is resolved by
`src/shared/sanitize/resolveSanitizeChannelId.ts`: a thread uses `parent_id`,
otherwise the current channel id. `/sanitize ls` lists active
`ChannelUrlSanitize` rows for the guild.

## Persistence

`ChannelUrlSanitize` belongs to `DiscordGuild`. An active row means the
sanitizer is on for that channel snowflake. `/sanitize off` soft-deletes the
row. Unique `(channel_id, deleted_at)` allows turning the feature back on
later. Thread ids are never stored.

## Gateway execution

`handleMessageCreate` and `handleMessageUpdate` in `src/gateway/handlers.ts`
call `runUrlSanitizer` after the `/gimme version` probe.

The sanitizer skips:

- DMs, bots, webhooks, empty content;
- message types other than default and reply;
- polls, components, voice messages, and forwarded snapshots;
- channels without an active opt-in (thread parent included);
- URLs that are already clean, or only WHATWG-normalized.

Text is cleaned with `@url-sanitize/merged` and `sanitizeText` from
`@url-sanitize/core`. Defaults unwrap redirects and strip tracking params.
Referral-marketing stripping and domain blocking stay off.

If at least one URL is cleaned or redirected:

1. Build `cleaned text` plus `\n-# <@authorId>`. Abort if that exceeds 2000
   characters.
2. Check View Channel, Send Messages, Manage Messages, and Attach Files when
   the original has attachments.
3. Download attachments from the Discord CDN and re-upload them. Abort without
   deleting if a file cannot be copied.
4. **Post first**, then delete the original. A failed post leaves the original
   in place. A failed delete is logged and may leave a duplicate.

`allowed_mentions.parse` is empty so the citation and original mentions do not
ping again. Replies keep `message_reference`. Stickers are resent by id.

Thread parent lookups are cached in memory for ten minutes.

## Intents and permissions

Identify now includes the privileged **Message Content** intent. Enable it in
the Developer Portal together with Server Members. Without it, guild message
`content` is empty and the sanitizer never fires. A disallowed intent closes
the gateway with `4014`.

The bot role needs Manage Messages in enabled channels. Manage Messages was
already listed for other moderation flows.

## Troubleshooting

- If messages are never rewritten, confirm Message Content is enabled, the
  gateway container is running, and `/sanitize status` is active in that
  channel.
- If the bot posts the cleaned copy but cannot delete the original, grant
  Manage Messages.
- If a message with files is left unchanged, check Attach Files and the
  attachment size (copy is capped at 25 MiB per file).
- Do not log raw message content.

## Implementation map

- Slash command: `src/commands/slash/sanitize/`
- Text sanitizer: `src/shared/sanitize/sanitizeMessageUrls.ts`
- Channel resolution: `src/shared/sanitize/resolveSanitizeChannelId.ts`
- Gateway rewrite: `src/gateway/runUrlSanitizer.ts`
- Entity: `src/db/entities/ChannelUrlSanitize.entity.ts`
- Tests: `tests/src/shared/sanitize/`, `tests/src/gateway/runUrlSanitizer.spec.ts`,
  `tests/src/commands/slashs/sanitize/sanitize.spec.ts`
