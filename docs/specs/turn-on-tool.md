# Offer a switched-off tool when it is needed

Status: implemented 2026-12-28. Related: [agent-browser.md](agent-browser.md), [agent-computer.md](agent-computer.md).

## Problem

Every built-in tool can be switched off in Settings, and Computer Use starts switched off. The model did
not know that a switched-off tool exists, so it answered "I can't do that" or asked the user to do the
step by hand. The user had to know which switch to look for, turn it on, and start a new chat.

## Behaviour

- The agent has a tool, `TurnOnTool`, that exists only while at least one built-in tool is switched off.
  Its description lists exactly those tools and says when each one is needed.
- The model decides, from the request itself, that a listed tool is needed. There is no keyword matching.
- The app shows a card: which tool, what it does, and the model's one-sentence reason in the user's
  language. Choices: **Turn on and continue**, **Not now**.
- After "Turn on and continue" the switch is saved, as if the user had used Settings, and the tool starts
  in the same chat. The next model step has it and continues the task.
- After "Not now" the model is told to go on without the tool, or to say plainly what cannot be done, and
  not to ask again unless the user brings it up. A second request for the same tool in the same turn is
  refused without showing a card.

## Tools

Browser, Computer Use, PDF, Word, Excel, PowerPoint, interactive views, Android emulator, iOS simulator
(macOS only). Not offered: Image Search (needs a service that the user configures first), Superpowers
(a way of working, not a tool), and plugins from other sources: their descriptions are text we did not
write and must not reach the model while they are off.

## Rules

- Always asks. No mode, saved rule or hook-free path turns a tool on silently, and there is no
  "always allow": the choice is saved in Settings by the act itself.
- Main agent only. Not in remote workspaces, where the switch belongs to another computer.
- Turning a tool on does not approve what it does: each site and each app is still asked about.
- The user's answer wins over a project that switches the tool off: the project's switch is turned on too. When a stronger setting (environment
  or command line) keeps it off, or it cannot start in this chat, the result says so. It never claims a
  tool that is not there.
- The reason is the model's text: it is shown as text only and is not logged.
