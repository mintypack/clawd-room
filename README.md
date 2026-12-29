# Clawd Room

A dashboard that shows your Claude Code sessions as an animated pixel-art room. Each session is a Clawd at a desk. When Claude waits for your answer, the whole screen turns yellow and a chime plays.

It only displays status. You cannot control Claude Code from it.

## Requirements

- Claude Code, running in Linux or WSL
- [Bun](https://bun.sh) and `curl`
- Tailscale with HTTPS turned on, to open it on another device

## Setup

1. Install and build: `bun install && bun run build`
2. Preview the hooks: `bun scripts/setup.ts preview`
3. Add them to `~/.claude/settings.json`: `bun scripts/setup.ts apply`. This saves a backup next to the file first.
4. Check the paths in `systemd/clawd-room.service`, then start it: `systemctl --user enable --now "$PWD/systemd/clawd-room.service"`
5. Share it with your tailnet: `tailscale serve --bg --https=8443 http://127.0.0.1:4310`. In WSL with Tailscale on Windows, use `tailscale.exe`.
6. Open `https://<your-machine>.<your-tailnet>.ts.net:8443` on the tablet and choose "Add to home screen" or "Install app".

### Usage and context

Plan usage and context come from the status line. Add this to your status line script, before it reads its input:

```bash
input=$(cat)
curl -s --max-time 1 -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:4311/status <<< "$input" >/dev/null 2>&1 &
exec <<< "$input"
```

## Undo

| Change      | How to undo it                                |
| ----------- | --------------------------------------------- |
| Hooks       | `bun scripts/setup.ts remove`                 |
| Status line | Delete the three lines above from your script |
| Service     | `systemctl --user disable --now clawd-room`   |
| Tailscale   | `tailscale serve --https=8443 off`            |

## Privacy

The server listens only on `127.0.0.1` and saves nothing to disk. Anyone who can reach the Tailscale address can read your session names, folders, questions, commands, and Claude's latest messages.

## Development

- `bun run check` runs the type checker, the linter, and the tests. `bun run check:slow` tests a long quiet connection.
- `/?sample=six` shows made-up sessions. The other names are in `src/web/sample.ts`.

Clawd is Anthropic's mascot. This is a personal project and is not affiliated with Anthropic.
