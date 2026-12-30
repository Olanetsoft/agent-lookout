# Agent Lookout

See every AI coding agent running on your computer on one page, and which one is waiting on you.

[![npm](https://img.shields.io/npm/v/agent-lookout)](https://www.npmjs.com/package/agent-lookout) [![CI](https://img.shields.io/github/actions/workflow/status/Olanetsoft/agent-lookout/ci.yml?branch=main&label=CI)](https://github.com/Olanetsoft/agent-lookout/actions/workflows/ci.yml) [![License](https://img.shields.io/npm/l/agent-lookout)](LICENSE) ![Node.js](https://img.shields.io/node/v/agent-lookout)

It watches 29 coding agents — including Claude Code, Codex, Antigravity, Gemini CLI, OpenCode, Cline, Copilot CLI and Kiro CLI — plus any tool that writes a small status file, with no setup. It never starts a session, and only stops one or answers a prompt when you press the button or set a rule.

[Install](#install) · [Download for Mac](https://github.com/Olanetsoft/agent-lookout/releases/latest) · [Guide](docs/GUIDE.md) · [Privacy](#privacy) · [Changelog](CHANGELOG.md) · [Website](https://www.agentlookout.app)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Olanetsoft/agent-lookout/main/docs/images/dashboard-day.png">
  <img alt="The Overview showing a Claude Code session waiting for permission to run npm test with Deny, Allow and Jump buttons, wait totals, the Last hour chart, the Sessions list and the Events log." src="https://raw.githubusercontent.com/Olanetsoft/agent-lookout/main/docs/images/dashboard-night.png">
</picture>

_A Claude Code session asks to run `npm test`. With the Claude Code plugin, Allow or Deny answers it from the page, and Jump takes you to it in Terminal._

## Install

With **Node.js 22.12 or newer** (macOS, Linux or Windows):

```sh
npx agent-lookout
```

Open http://127.0.0.1:4777. Sessions appear within a few seconds.

**Mac app:** download from the [latest release](https://github.com/Olanetsoft/agent-lookout/releases/latest) (`arm64` or `x64`, macOS 13+, no Node.js needed) and drag to Applications. On first launch, press Open Anyway in System Settings › Privacy & Security.

**Answer Claude Code prompts from the page** (the Mac app adds this plugin automatically on first launch):

```text
/plugin marketplace add Olanetsoft/agent-lookout
/plugin install agent-lookout@agent-lookout
```

See [docs/INSTALL.md](docs/INSTALL.md) for background setup, custom ports, updates and agent-assisted installation.

## What it does

- Lists sessions waiting for your permission or an answer longest first, showing what Claude Code is asking.
- Groups every other session by status, repository or board, with folder, git branch, last message and token counts where supported.
- Lets you Allow or Deny a Claude Code prompt, jump to its terminal or editor, or stop a session.
- Sends alerts through desktop notifications, email, webhook, ntfy or Pushover, all off until you configure them.
- Works from the terminal (`npx agent-lookout status`) and over MCP (`claude mcp add --scope user agent-lookout -- npx -y agent-lookout mcp`).

See [docs/GUIDE.md](docs/GUIDE.md) for the full walkthrough.

## Supported agents and systems

Claude Code, Codex (desktop app) and Antigravity have been checked against live installations; the remaining adapters were built from upstream source or documentation. Each adapter's exact files, limits and verification status live in [docs/adapters/](docs/adapters/) and [What each agent can report](docs/GUIDE.md#what-each-agent-can-report). Any other tool can integrate by writing one small JSON file per session ([Your own agents](docs/GUIDE.md#your-own-agents)).

<details>
<summary>Capability matrix for all 30 supported sources</summary>

<!-- Checked against the adapters by tests/integration/collector/adapters/adapter.test.ts -->

| Agent            | Needs you | Jump   | Quiet for | Tokens | Stop   | Answer |
| ---------------- | --------- | ------ | --------- | ------ | ------ | ------ |
| Claude Code      | Yes       | Partly | No        | Partly | Partly | Partly |
| Codex            | Partly    | No     | Yes       | Yes    | No     | No     |
| Antigravity CLI  | Partly    | No     | Yes       | Yes    | No     | No     |
| Antigravity      | Partly    | No     | Yes       | Yes    | No     | No     |
| Mistral Vibe     | Partly    | No     | Yes       | Yes    | No     | No     |
| Gemini CLI       | No        | No     | Yes       | Yes    | No     | No     |
| OpenCode         | Partly    | No     | No        | Partly | No     | No     |
| Qwen Code        | Partly    | Partly | Yes       | Yes    | No     | No     |
| Hermes Agent     | Partly    | No     | No        | No     | No     | No     |
| Cline            | Partly    | No     | Yes       | No     | No     | No     |
| Goose            | No        | No     | No        | No     | No     | No     |
| Pi               | No        | No     | No        | No     | No     | No     |
| Kimi Code        | Partly    | No     | Partly    | No     | No     | No     |
| Continue         | No        | No     | No        | No     | No     | No     |
| Crush            | No        | No     | No        | No     | No     | No     |
| Kilo Code        | Partly    | No     | No        | Yes    | No     | No     |
| MiMo Code        | Partly    | No     | No        | Yes    | No     | No     |
| Kimchi           | No        | No     | No        | No     | No     | No     |
| Prime Agent      | No        | No     | Partly    | No     | No     | No     |
| fx               | No        | No     | Partly    | No     | No     | No     |
| Unreal Agent     | No        | No     | Yes       | No     | No     | No     |
| Autohand Code    | Partly    | Partly | Partly    | No     | No     | No     |
| DeepSeek Harness | Partly    | No     | Partly    | No     | No     | No     |
| Droid            | Partly    | No     | Partly    | No     | No     | No     |
| Grok Build       | Partly    | Partly | Partly    | No     | No     | No     |
| Oh My Pi         | Partly    | No     | Partly    | No     | No     | No     |
| Muse Code        | Partly    | No     | Partly    | No     | No     | No     |
| Copilot CLI      | Partly    | No     | Partly    | No     | No     | No     |
| Kiro CLI         | Partly    | No     | Partly    | No     | No     | No     |
| Status files     | Partly    | No     | Partly    | No     | No     | No     |

</details>

<details>
<summary>Platform support (macOS, Linux, Windows)</summary>

| Feature                                             | macOS | Linux | Windows |
| --------------------------------------------------- | ----- | ----- | ------- |
| Dashboard, `status`, `mcp`, email, webhook, pushes  | Yes   | Yes   | Yes     |
| Jump to VS Code                                     | Yes   | Yes   | Yes     |
| Jump to tmux, Stop, Allow/Deny, rules, Resume       | Yes   | Yes   | No      |
| Jump to Terminal/iTerm2, Mac app, background alerts | Yes   | No    | No      |

Built and used on macOS; Linux and Windows are tested in CI. See [On Linux](docs/GUIDE.md#on-linux) and [On Windows](docs/GUIDE.md#on-windows).

</details>

## Privacy

By default Agent Lookout listens on `127.0.0.1` only and sends nothing off your machine (the Mac app's daily update check on GitHub can be turned off in Settings). Alerts, pull requests and remote machines stay off until you configure them. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## Documentation

- [docs/INSTALL.md](docs/INSTALL.md) — install, background run, ports and updates
- [docs/GUIDE.md](docs/GUIDE.md) — UI walkthrough, settings, troubleshooting and per-agent details
- [docs/adapters/](docs/adapters/) — files read, versions and known gaps for each agent
- [docs/API.md](docs/API.md) — local HTTP API
- [docs/TOUR.md](docs/TOUR.md) & [AGENTS.md](AGENTS.md) — architecture and contributor/agent guidelines
- [CONTRIBUTING.md](CONTRIBUTING.md) — setup, checks and adding an adapter
- [CHANGELOG.md](CHANGELOG.md) — release history

## License

[MIT](LICENSE). See [DISCLAIMER.md](DISCLAIMER.md) and `dist/THIRD-PARTY-LICENSES.md`.
