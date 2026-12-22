import type { DeepCodeServerModel } from "@zcode/ui";

/**
 * DeepCode model names for the phone page (2026-12-22). The desktop app gets them with
 * the subscription status; the phone has no such bridge and showed the names built into
 * the bundle, so a rename on the server never reached it. The page is served by the same
 * server as the gateway, so it asks that origin. Which models appear is still decided by
 * the desktop Host from the user's plan; this only names them.
 */
export async function loadDeepCodeModelNames(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 5_000,
): Promise<DeepCodeServerModel[]> {
  try {
    const res = await fetchImpl("/v1/public/model-names", {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { models?: unknown };
    if (!Array.isArray(body.models)) return [];
    return (body.models as Partial<DeepCodeServerModel>[]).flatMap((m) =>
      typeof m?.id === "string" && typeof m.name === "string" && m.name
        ? [
            {
              id: m.id,
              name: m.name,
              description: typeof m.description === "string" ? m.description : null,
              free: m.free === true,
            },
          ]
        : [],
    );
  } catch {
    // Offline or an older server: keep the names built into the bundle.
    return [];
  }
}
