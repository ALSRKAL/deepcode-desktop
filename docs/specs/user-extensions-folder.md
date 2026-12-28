# One folder for what the user adds

Status: implemented 2026-12-28.

## Problem

The rename from `.zcodium` to `.deepcode` reached Settings but not the agent. Settings saved skills, MCP
servers, commands, hooks, project agents and the user's instructions under `.deepcode`; the agent looked
under `.zcodium`. Everything a user added in Settings was silently ignored, in every release up to
v0.1.27. The bundled configuration guide named a third folder that never existed.

## Rules

- What a person adds or edits lives in `.deepcode`, for the user (`~/.deepcode`) and for a project
  (`<project>/.deepcode`): `skills/`, `commands/`, `agents/` (project), `workflows/`, `AGENTS.md`,
  `cli/config.json` (user) and `config.json` (project). Settings and the agent use the same constants
  from `packages/shared/src/appDirNames.ts`; no literals.
- `~/.zcodium` stays the agent's own storage (conversations, plugin cache, user agents, hook trust).
  Moving it would risk people's conversation history for no gain.
- Plugins may carry `.deepcode-plugin/plugin.json` or the older `.zcodium-plugin/plugin.json`.

## Existing installs

- `~/.zcodium/cli/config.json` held what the agent itself wrote (which plugins are on). It is merged into
  `~/.deepcode/cli/config.json` once. Values already in the new file win; the old file is left alone
  because another product may use it. A marker file next to the new config records that it was done.
- Skills, commands, project agents, saved workflows and `AGENTS.md` in the old folder are still read,
  after the new one.
