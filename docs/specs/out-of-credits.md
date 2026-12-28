# Out of credits before the period ends

Owner request 2026-12-28.

- When a plan's credits are used up but its period is still running, models that cost credits
  stop and free models keep working until the period ends. The gateway decides this; the app
  only shows it.
- Status: `lock` stays null and `paidLock: { renewUrl }` is set. When the plan has no free
  model to offer, `lock.reason = "quota_exhausted"` blocks the app as before. An older gateway
  sends no `paidLock`, and the app behaves as before.
- Model menu: each paid model is dimmed with a warning icon, a "no credits" badge and a tooltip
  that says why. Clicking it opens the billing page.
- Composer: while a stopped model is the selected one, a notice above the input says that
  credits ran out, until which date free models work, and offers one click to a free model
  and one to renew. The model name in the toolbar carries the same warning icon. With a free
  model selected nothing is shown.
- The app never switches the model by itself, and never blocks sending: right after a renewal
  its own status can be up to a minute old.
