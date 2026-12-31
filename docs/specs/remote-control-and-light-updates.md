# Remote control and light updates

The owner can change the installed app without shipping a full installer. Two paths, both next to the
existing full auto-update, which stays as it is.

## 1. Remote control (no download)

`GET <web>/api/v1/client/control` answers every app, signed in or not. The main process asks at start,
every 10 minutes, and when a window gets focus after more than 2 minutes. The answer is saved to
`~/.deepcode/live/control.json`; when the server cannot be reached the saved answer stays in force.

- `disabled`: ids of features that are off for everyone: the built-in tools (`SwitchableToolId`) and
  `voice-input`. A tool that is off remotely is not loaded in new conversations and the agent neither
  uses it nor offers to turn it on. Conversations already open keep it until the app restarts.
- `notices`: short announcements in Arabic and English, shown at the top of the window until the user
  closes them. A closed notice does not come back. Links open only on our own site.
- A notice with `gift` is a plan for one customer. It opens in the middle of the window with *Claim* and
  *Cancel*. Claim posts its id to `POST <web>/api/v1/client/gift` with the device key; the plan and its
  days start then, once. Cancel hides it until the app is opened again; the owner decides how long it can
  be claimed. The app asks with `g=1`, because an app without this window would show it as plain news.
- `agentNote`: extra text for the agent (4,000 characters at most), added to new conversations below the
  user's own instructions, which win when they disagree. It is shown to nobody but never holds secrets.
- Skills and tool servers the owner publishes come through the signed content sync that already exists
  (`ManagedContentSyncService`), for signed-in users. Skills land in `~/.deepcode/managed/skills` and rank
  below the user's own. Tool servers are only recommendations: the agent may offer one that fits the task
  through `AddExtension`, and the user decides. A skill taken off the site leaves the computer too.
- A skill travels as a plain tar with `SKILL.md` at its root. The site rewrites what the owner uploads (a
  single `SKILL.md`, or a tar of the skill's folder) into that form and refuses anything else.
- Unknown ids and malformed fields are ignored; one bad field never drops the others.

## 2. Light update

A light update replaces the app's own JavaScript: window, main, background programs, agent and its
bundled plugins. It never replaces Electron, native libraries or `node_modules`.

### Package

- `<id>.dclive`: all its files one after another, Brotli-compressed.
- `<id>.json`: `{format, id, sequence, baseVersion, notes, archive:{sha256,size}, files:[{path, sha256,
  size, exec?}]}`. Paths start with `out/` (window, main, background) or `glm/` (agent). `node_modules` and
  native files are never in it.
- `<id>.sig`: Ed25519 signature over the exact bytes of the JSON file.

The private key exists only as a GitHub Actions secret. The public key is compiled into the installed app.
An app built without a public key never looks for light updates.

A light update belongs to one full version (`baseVersion`). Packing refuses when anything it cannot carry
changed since that version: dependencies, patches, Electron, native code, installer settings.

### Install

1. The control answer may carry `live: {id, sequence, manifestUrl, signatureUrl, archiveUrl}`.
2. The app ignores it unless the signature is valid, `baseVersion` equals the installed version, and
   `sequence` is higher than any sequence this installed version has already run or refused.
3. The archive is checked against the signed hash, unpacked to a temporary folder, and moved into
   `~/.deepcode/live/versions/<id>` in one step. The agent's `node_modules` stay in the installed app; the
   light update holds links to them, made again on each start because an AppImage moves.
4. The user sees "An improvement is ready" with *Restart now* and *Later*. Nothing restarts by itself;
   otherwise it starts with the next launch.

### Start

The small start file inside the installed app decides, before any other app code:

- No light update, another full version, a bad signature or a changed file → the installed version runs.
- On each start, code with full rights (main, background, bridges) is checked by hash against the signed
  list; window and agent files, checked by hash when installed, are checked by size.
- A light update that has not proven itself is allowed two starts. It proves itself when the main window
  has drawn its content and local storage is ready. After two starts without that, or when loading it
  throws, it is refused for good and the last light update that proved itself runs, else the installed
  version.
- `--no-live-update` starts the installed version once.

Background programs start through a file of the installed app, which lets the replaced code find the
installed app's libraries, both for `import`/`require` and for `require.resolve` (terminal, browser).
Folders of versions no longer needed are deleted at start, before the first question to the site, so an
update being installed is never touched.

### Stop

When the owner stops a light update, the control answer carries its id in `stopped`. The app returns to
the version it had before at the next launch and tells the user nothing.

## Making one

The manual workflow `light-update.yml` builds for a named release, signs in a separate job that runs no
dependency code, and publishes the pre-release `live-<id>`. The site lists it as a draft. Before a full
version is released, the installer check of every system tries a good and a broken light update signed with
a throwaway key (`scripts/live-update/make-trial.mjs`, `--light-updates`).

After it is made and before it is sent to anyone, `light-update-check.yml` installs the real package on the
real full version on Windows, macOS and Linux; on macOS a complete full update follows, with two clicks.

## Rollout on the site

Draft → testers (accounts chosen by email) → a share of users (10, 25, 50, 100 %) → stopped. The share is
decided by a random number from 0 to 99 the app draws once and keeps; besides the version it is the only
thing sent. A signed-in app also sends its device key, over https only, so the site can recognise testers. Only one light update per full version is offered at a time.

## Settled choices

- The existing auto-update code is not changed. A full version always wins over a light update made for
  an older one, whose files are then deleted.
- The command-line mode (`--cli`) always uses the installed agent, and so do remote hosts (SSH, WSL,
  Docker) and the phone page. A light update must therefore keep the protocol between them unchanged; one
  that changes it belongs in a full version.
- *Restart now* does nothing while a conversation is running, and says so.
