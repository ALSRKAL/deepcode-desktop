/**
 * Walks the first-open welcome flow (docs/specs/welcome-flow.md) as a user would:
 * welcome → three setup steps → new model → workspace. `shot(name)` is optional.
 */
export async function walkWelcomeFlow(page, { timeoutMs = 120_000, shot = async () => {} } = {}) {
  const flow = page.locator('[data-testid="welcome-flow"]');
  const settle = () => page.waitForTimeout(1_400);
  await flow.waitFor({ timeout: timeoutMs });
  await settle();
  await shot("welcome-1-hello");
  await page.locator('[data-testid="welcome-start"]').click();

  const setup = page.locator('[data-testid="onboarding-page"]');
  const setupShown = await setup.waitFor({ timeout: 10_000 }).then(
    () => true,
    () => false,
  );
  if (setupShown) {
    for (let step = 1; step <= 3; step++) {
      await shot(`welcome-2-setup-${step}`);
      // The last button of the footer row is the primary one (Next / Next / Start).
      await setup.locator("footer button").last().click();
      await page.waitForTimeout(400);
    }
  }

  await page
    .locator('[data-testid="welcome-flow"][data-stage="model"]')
    .waitFor({ timeout: 20_000 });
  await settle();
  await shot("welcome-3-model");
  const text = await flow.innerText();
  const later = page.locator('[data-testid="welcome-later"]');
  if ((await later.count()) > 0) await later.click();
  else await page.locator('[data-testid="welcome-finish"]').click();
  await flow.waitFor({ state: "detached", timeout: 10_000 });
  return { setupShown, text };
}
