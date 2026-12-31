# Clawd Room

A dashboard that shows your Claude Code sessions as an animated pixel-art room. Put it on a spare tablet and see what every session is doing at a glance.

![Six Claude Code sessions working at their desks](screenshots/room.gif)

Each session is a Clawd at a desk. When Claude waits for your answer, the whole screen turns yellow and a chime plays.

![A yellow full-screen alert showing the question Claude is asking](screenshots/waiting.png)

It only displays status. You cannot control Claude Code from it.

## What you see

| In the room                                      | What it means                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Typing, reading, hammering, or using a telescope | Running a command, reading, editing, or using the web                                 |
| Small Clawds                                     | Subagents at work                                                                     |
| Raised hand                                      | Claude ended its turn with a question                                                 |
| Smoke                                            | The turn stopped with an error                                                        |
| Pile of paper on the desk                        | How full the context is. Compacting clears it.                                        |
| Whiteboard                                       | Tasks of the latest active session, or of the one you tapped                          |
| Bars at the top                                  | Plan usage, and whether it will last until the reset                                  |
| Clawd on the sofa                                | Sessions that have been quiet for two hours, or that did not get one of the six desks |

Tap a desk to see that session's last message, tasks, and recent actions. The room also fits a portrait screen or half of a tablet screen.

| Session details                                                            | Permission request                                                                                 | Portrait                                                                             |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| <img src="screenshots/detail.png" alt="Session details panel" width="340"> | <img src="screenshots/permission.png" alt="Alert for a command that needs permission" width="340"> | <img src="screenshots/portrait.png" alt="The room on a portrait screen" width="135"> |

All screenshots use made-up sessions.

## Requirements

- Claude Code, running in Linux or WSL
- [Bun](https://bun.sh) and `curl`
- [Tailscale](https://tailscale.com) with HTTPS turned on, to open it on another device

## Try it without setup

This shows made-up sessions and does not change your Claude Code settings:

```bash
git clone https://github.com/mintypack/clawd-room.git
cd clawd-room
bun install && bun run build
bun run start
```

Then open <http://localhost:4310/?sample=six>. Try `waiting`, `permission`, or `subagents` in place of `six`. The other names are in `src/web/sample.ts`.

## Setup

1. Clone and build it as shown above. Stop the server if it is still running.
2. Preview the hooks: `bun scripts/setup.ts preview`
3. Add them to `~/.claude/settings.json`: `bun scripts/setup.ts apply`. This saves a backup next to the file first.
4. Change the paths in `systemd/clawd-room.service` to match your computer, then start it: `systemctl --user enable --now "$PWD/systemd/clawd-room.service"`
5. Open <http://localhost:4310>.

### On a tablet

1. Share the page with your tailnet: `tailscale serve --bg --https=8443 http://127.0.0.1:4310`. In WSL with Tailscale on Windows, use `tailscale.exe`.
2. Open `https://<your-machine>.<your-tailnet>.ts.net:8443` on the tablet and choose "Add to home screen" or "Install app".
3. Tap the page once to turn on sound.

### Usage and context

Plan usage and context come from the status line. Add this to your status line script, before it reads its input:

```bash
input=$(cat)
curl -s --max-time 1 -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:4311/status <<< "$input" >/dev/null 2>&1 &
exec <<< "$input"
```

## How it works

```mermaid
flowchart LR
  CC[Claude Code] -->|hooks and status line| Intake[Event intake, port 4311]
  Files[Session files in ~/.claude/sessions] --> State[Room state in memory]
  Intake --> State
  State --> Web[Read-only page, port 4310]
  Web --> Browser[Browser on this computer]
  Web -->|Tailscale HTTPS| Tablet
```

## Privacy

The server listens only on `127.0.0.1` and saves nothing to disk. The event intake is never shared. Anyone who can reach the Tailscale address can read your session names, folders, questions, commands, and Claude's latest messages.

## Undo

| Change      | How to undo it                                |
| ----------- | --------------------------------------------- |
| Hooks       | `bun scripts/setup.ts remove`                 |
| Status line | Delete the three lines above from your script |
| Service     | `systemctl --user disable --now clawd-room`   |
| Tailscale   | `tailscale serve --https=8443 off`            |

## Development

- `bun run check` runs the type checker, the linter, and the tests. `bun run check:slow` tests a long quiet connection.
- `git config core.hooksPath .githooks` runs the checks before every commit.

Clawd is Anthropic's mascot. This is a personal project and is not affiliated with Anthropic.
