# What's new

Owner request 2026-12-28: after an update, show the new features once, briefly, with moving pictures.

- Desktop only. One dialog with a few slides: a moving scene, a title and one sentence.
- Shown at most once per `WHATS_NEW_VERSION`, at the first start of the updated app. Bump the
  version and replace the slides for a release worth explaining; a small release changes nothing.
- A new user does not see it: finishing the welcome flow also marks the current version as seen.
  The dialog waits for the welcome flow, and the account lock dialog waits for this one.
- The scenes are drawn by the app instead of video files: sharp on every screen, in the user's
  language and theme, a few KB, offline. The voice and effort scenes use the real controls.
- Slides advance by themselves like a short video and stop at the last one. Pointer or keyboard
  focus on the scene, or using the arrows or the slide buttons, stops the automatic advance.
- With "reduce motion" on, each scene shows its final picture and slides change only by hand.
- Closing it in any way (Start, ×, Escape) marks it as seen. If saving fails, the user still
  continues and sees it at the next start.

Checks: `packages/ui/src/whats-new/whatsNewState.test.ts`.
