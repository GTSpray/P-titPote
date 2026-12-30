## Sanitize Workflow

The `/sanitize` command removes tracking parameters from links posted in a
channel. It is **off by default** and enabled **per channel**, so a links
channel can keep original URLs while a discussion channel gets cleaned ones.

### Intent

When a member posts a message with tracking noise (`utm_*`, `fbclid`, share
ids, Google/Facebook redirect wrappers, …), P'tit Pote republishes the same
text with cleaned URLs and deletes the original. The replacement keeps
attachments, stickers, and replies, and adds a short author citation because
the new message is posted by the bot.

### Moderator flow

All `/sanitize` subcommands require guild scope and moderator permissions:
Administrator, Manage Server, Manage Channels, Manage Messages, Kick Members,
or Ban Members.

The command applies to the **current channel**. If you run it inside a thread,
it applies to the parent channel. Threads inherit the parent setting.

1. **Enable** with `/sanitize on` in a discussion channel.
   - Success replies ephemerally with **Ok! Je nettoierai les liens trackés
     dans ce salon ;)**.
   - If it is already on: **Ahem... le sanitizer de liens est déjà actif dans
     ce salon 🤷**.

![Enable sanitize](./sanitize-on.gif)

2. **Check** with `/sanitize status`.
   - **Sanitizer de liens : actif dans ce salon** or **Sanitizer de liens :
     inactif dans ce salon**.

![Sanitize status](./sanitize-status.gif)

3. **List** enabled channels with `/sanitize ls`.
   - Empty list: **Ahem... aucun salon n'a le sanitizer de liens 🤷**.

![List sanitize channels](./sanitize-ls.gif)

4. **Disable** with `/sanitize off`.
   - Success: **Ok! Je ne toucherai plus aux liens dans ce salon ;)**.
   - If it is already off: **Ahem... le sanitizer de liens est déjà inactif
     dans ce salon 🤷**.

![Disable sanitize](./sanitize-off.gif)

### Automatic cleanup

Once a channel is enabled, a tracked link looks like this after the bot
rewrites it:

```
voir https://example.com/article?id=123
-# @Alex
```

The original tracked URL is gone. Mentions in the original text stay visible
but are not pinged again.

![Clean tracked URL](./sanitize-clean.gif)

### Constraints

- Guild-only, moderator-only.
- Opt-in per channel, not per server.
- The bot needs **Manage Messages**, **Send Messages**, and **Attach Files**
  when the original message has files. If a permission or attachment copy
  fails, the original message is left untouched.
- Messages from bots, webhooks, polls, voice messages, and slash-command
  replies are ignored.
- Leave link-sharing channels disabled so members can keep campaign URLs.

### Permissions reminder

Non-moderators who try `/sanitize` get **Ahem... je ne suis pas habilité à le
faire 🤷**.
