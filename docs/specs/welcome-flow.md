# Welcome flow (desktop)

Owner request 2026-12-23. The three-step setup existed but opened only from Settings or a
shortcut, so users never saw it.

## Rules

- Desktop only. The phone page and the web client never show it.
- Shown once per `WELCOME_VERSION`, to new and existing users, signed in or not. Bump the
  version to show everyone the last page again for a later model.
- Order: welcome, then the setup (occupation, mode, preferences) only when
  `onboardingOccupation` was never saved, then the new model. Skipping or closing the setup
  still ends on the model page.
- The model has the name used by the user's own plan (Flow, Plus, Max, Ultra). Without it in
  the plan the page says DeepCode Plus, the name in the first paid plan, and offers the plans.
- Scores come from the base model's official model card. The page claims only the benchmark
  the model leads, and the note says that Claude Opus 5.5 leads others.
- Opening the setup automatically must not change an existing user's memory or suggestion
  settings unless they choose so.

- The account lock dialog (out of credits, expired) waits until the flow has ended.
- A system in Arabic opens the app, and so the flow, in Arabic.

## State

| State        | Owner                                                                 |
| ------------ | --------------------------------------------------------------------- |
| Seen version | `AppSettings.welcomeSeenVersion` (written when the model page closes) |
| Current page | `WelcomeFlow` component state                                         |
| Setup open   | `newUserOnboardingOpen` in the UI store (unchanged)                   |

```
start -> settings loaded -> seen version differs?
  no  -> workspace
  yes -> welcome -> [setup: save / skip / Esc] -> model -> write seen version -> workspace
```

If writing the version fails, the user still enters the app and sees the flow at the next start.

## Checks

- `packages/ui/src/onboarding/welcomeFlowState.test.ts`
- `scripts/ci/deepcode-packaged-smoke.mjs` walks the flow in the packaged app and checks that
  it is gone after a restart.
