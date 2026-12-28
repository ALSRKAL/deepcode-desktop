# In-app browser for the agent

The agent opens pages in the app's own browser, in the side pane of the project it works on, when
seeing the page is what settles the question. The user watches it work.

## Why

Browser control already existed, but only as JavaScript the model writes against `agent.browsers`
after loading an 18 KB skill, with a bootstrap in every call. Nothing told the model when to use it,
and every step asked for approval under the name `mcp__node_repl__js`, even for the user's own
localhost page.

## The `browser` tool

`node_repl` offers a second tool, `mcp__node_repl__browser`. One call is one action:
`open`, `read`, `click`, `hover`, `type`, `select`, `press`, `scroll`, `wait`, `screenshot`,
`resize`, `back`, `reload`, `dialog`, `close`.

- It is offered only when the Browser Use plugin is enabled and a browser is connected. Computer Use
  alone does not offer it.
- It acts on the session's active tab. `open` reuses the tab already on the same site.
- Every result is text the model can act on: address, title, page errors since the page loaded,
  layout problems (page wider than the window, images that did not load) and the page as an
  accessibility tree. Models that cannot see images therefore still get a real check.
- `target` is what the tree shows: `button "Save"`, plain visible text, or `css=…`. No match or
  several matches is an error that says so and includes the current page.
- `open` accepts an address or an HTML file of the project. A file is served by a loopback server
  that only answers for a `<project>-<random>.localhost` name, only serves web file types from the
  project folder, and refuses names starting with a dot. `file://` stays blocked.
- `open` waits up to 15 s for a local address nobody is listening on yet, then says so.
- The JavaScript API and the skill stay for what the tool does not cover.

## When the agent uses it

The session guidance says so whenever the tool is offered: after changing something visible in a web
project, when the user reports or asks about something on a page, or when the user gives an address to
check. Not for questions, code reading, backend, config, docs or test-only work, nor to read public
documentation.

## Approval

| Page                                                         | Looking (`open`, `read`, `scroll`, `wait`, `screenshot`, `resize`, `hover`, `back`, `reload`, `close`) | Acting (`click`, `type`, `select`, `press`, `dialog`) |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Local (`localhost`, `*.localhost`, loopback, a project file) | no approval                                                                                            | no approval                                           |
| Any other site                                               | `open` asks; the rest is free on the page it opened                                                    | asks                                                  |

The page used for the decision is the address the browser last reported for the session, recorded as
soon as a call returns, so a local page that redirects elsewhere is no longer local. When the page is
unknown, looking is free and acting asks. The tool refuses to act when the page's site is no longer the
one the agent last saw, and returns the current page instead.

Plan mode asks for the same steps as the default mode. Full access and the user's own allow/deny rules
keep their meaning. "Always allow" is saved for one site; it is not offered when the site is unknown.
The address is parsed by one shared function in both the permission check and the tool.

The approval dialog shows the browser, the step and the site, not the internal tool name.

## In the chat

A browser step shows a globe, the model's own title for the step, and for `open` the site or file.
Opening the step shows the screenshot; the page text the model read is folded under "Page content". The
internal input is not shown.

## Page errors

The desktop browser keeps the last 50 console errors and warnings per tab and clears them on a new
page. `consoleMessages` returns them.

## When a page misbehaves

- `open` checks the address the page really ended on. If the page process died or the page stayed blank, it opens the
  page once more in a new tab, and reports a failure if that does not help. It never says "opened" for a blank page.
  Real network errors (refused, unknown host) are reported at once.
- An open `alert`/`confirm` stops all page scripts. Every step looks for a dialog before asking the page anything, and
  a click that opens one ends at once instead of waiting for its timeout.
- The guidance on when to use the browser is part of the first request. The system prompt is fixed before the browser
  server has connected, so the prompt goes by configuration until the tool list is known.
- The preload that shows page dialogs runs inside the web page, so it is bundled without `keepNames`.
- A navigation timeout only means the page is still loading, which is normal on a slow computer. The tool keeps waiting
  for the real address instead of reporting a failure, and takes a screenshot again when the first frame was not ready.
- Running or showing the project is not a request to change it. The agent reports problems it notices and offers a fix.
- A conversation waits about 15 seconds for its tool servers. On a slow computer the browser can be ready later than that,
  so a server that connects late is offered to the model from its next request on, instead of being missing for the whole
  conversation.
