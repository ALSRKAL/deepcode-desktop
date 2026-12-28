# Pick the right tool, and add the one that is missing

Status: implemented 2026-12-28. Related: [turn-on-tool.md](turn-on-tool.md),
[user-extensions-folder.md](user-extensions-folder.md).

## Problem

The agent used a skill or a connected service (MCP) only when it happened to notice it. When nothing
installed fitted the job it stopped at "I can't", and the user had to know what a skill or an MCP server
is, find one, and work out where it goes.

## Behaviour

- Session guidance tells the agent how to choose: matching skill first, then the tool made for the job,
  then plain files and commands. Many tasks need no add-on and must not get one.
- When a skill or service would clearly do the job better and none is installed or switched off, the
  agent looks on the web, reads the source page, and calls `AddExtension`.
- The app shows a card: what it is, why, where it comes from, and exactly what will be saved (the full
  skill text, or the full command or address). Choices: **Add and continue**, **Not now**.
- After "Add and continue" it is saved in the user's own folder, appears in Settings, and works in the
  same chat.
- After "Not now" nothing is saved. The agent gives the steps and the text ready to copy when that helps
  the user, and goes on without it.

## Rules

- Always asks. No mode or saved rule adds anything silently, and there is no "always allow": a server
  runs a program on the user's computer, and a skill is instructions the agent will follow later.
- Main agent only. Not in remote workspaces.
- Never replaces something that exists under the same name.
- Keys and passwords never pass through the chat or the model. The agent gives only the names of the
  values a server needs; the server is saved switched off, and the user types them in Settings.
- A server that does not start is removed again, and the agent gets the reason. It never claims a tool
  that is not there. A server that needs a sign-in is kept, and the user signs in from Settings.
- Addresses must be https, except on this computer.
- The skill list keeps a short description for every skill when it is long, instead of dropping all of
  them: a bare name is not enough to choose by.
