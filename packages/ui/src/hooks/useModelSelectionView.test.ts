import { describe, expect, it } from "vitest";
import type { IModelSelectionService, ModelSelectionView } from "@zcode/services";
import { retainedView, type OwnedModelSelectionState } from "@/hooks/useModelSelectionView.js";

const service = {} as IModelSelectionService;
const view = { revision: 1 } as ModelSelectionView;
const owned = (state: OwnedModelSelectionState["state"]): OwnedModelSelectionState => ({
  service,
  enabled: true,
  unavailableReason: "remote-waiting",
  inputKey: "a",
  state,
});

describe("the model list while a new effort level is read", () => {
  it("keeps the last list, also across several quick changes", () => {
    expect(retainedView(owned({ status: "ready", view }), service, true)).toBe(view);
    expect(retainedView(owned({ status: "loading", previousView: view }), service, true)).toBe(
      view,
    );
  });

  it("never carries a list over to another host or a disabled one", () => {
    const ready = owned({ status: "ready", view });
    expect(retainedView(ready, {} as IModelSelectionService, true)).toBeUndefined();
    expect(retainedView(ready, null, true)).toBeUndefined();
    expect(retainedView(ready, service, false)).toBeUndefined();
    expect(retainedView({ ...ready, enabled: false }, service, true)).toBeUndefined();
  });

  it("has nothing to keep on the first read or after an error", () => {
    expect(retainedView(owned({ status: "loading" }), service, true)).toBeUndefined();
    expect(
      retainedView(owned({ status: "error", error: new Error("x") }), service, true),
    ).toBeUndefined();
  });
});
