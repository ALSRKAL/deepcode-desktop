# macOS updates without an Apple certificate

The app downloads and checks the new version itself, then quits; a small helper script waits for the
app to close, puts the new `.app` in place of the old one and opens it (`macUnsignedUpdate.ts`).

## What went wrong (2026-12-29)

- "Restart to update" closed the main window but the app kept running. The update window is locked
  while an update is downloading or ready (`setClosable(false)`), and on macOS Electron cancels the
  whole quit when one window is not closable (`NativeWindowMac::Close` → `OnWindowCloseCancelled`).
- The user pressed the button again, so a second helper waited next to the first. When the app closed,
  both ran at once: one deleted the old app while the other moved it, and the new version ended up
  inside the old folder. macOS then showed the app as damaged.
- Downloading the same version again failed with `ENOTEMPTY` when an earlier download had not been
  installed: Electron's file functions treat `app.asar` as a folder and cannot delete around it.

## Rules

- Once the app is told to quit, the update window is unlocked before any window is closed.
- Only one helper runs. Pressing the button again while it waits only asks the app to quit again.
- Two helpers for one download exclude each other with a lock folder, whoever started them.
- The helper changes nothing if the app is still running after two minutes, or if the new version is
  missing or incomplete. The user can press the button again.
- Every step either finishes or puts the old app back. An app folder is never moved into another one.
- A download that was left behind never blocks the next one; it is deleted with the system's `rm`.
- The new version is opened after the swap; the old one is opened again if the swap failed.

## Checks

`macUnsignedUpdate.test.ts` runs the real script on small folders: one helper, two at once, app that
never closes, incomplete download, and a move that fails. `scripts/mac-locked-window-quit.mjs` shows
on a real macOS machine that a locked window blocks quitting and an unlocked one does not. `light-update-check.yml` does a
complete update on macOS with two clicks, after an earlier download of the same version was left behind.
