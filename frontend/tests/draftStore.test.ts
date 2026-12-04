import { describe, expect, it } from "vitest";
import { emptyDraft } from "../src/domain/validation";
import { DRAFT_STORAGE_KEY, DRAFT_VERSION, draftStore, isEmptyDraft } from "../src/entry/draftStore";

const V = DRAFT_VERSION;

const typed = () => ({ ...emptyDraft(), stem: "Which service stores objects?" });

describe("draft store (qd.draft, Req 4.2)", () => {
  it("gives the draft back only to the user who typed it", () => {
    draftStore.save("user-a", typed());
    expect(draftStore.read("user-a")?.stem).toBe("Which service stores objects?");
    expect(draftStore.read("user-b")).toBeNull();
  });

  it("an empty draft removes the entry instead of storing it", () => {
    draftStore.save("user-a", typed());
    draftStore.save("user-a", emptyDraft());
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(isEmptyDraft(emptyDraft())).toBe(true);
  });

  it("clear removes it", () => {
    draftStore.save("user-a", typed());
    draftStore.clear();
    expect(draftStore.read("user-a")).toBeNull();
  });

  it.each([
    ["not JSON", "{oops"],
    ["another version", JSON.stringify({ v: V + 1, owner: "user-a", draft: typed() })],
    ["an unversioned draft (no envelope)", JSON.stringify(typed())],
    ["an envelope without an owner", JSON.stringify({ v: V, draft: typed() })],
    ["a wrong shape", JSON.stringify({ v: V, owner: "user-a", draft: { stem: 42, options: "x" } })],
    [
      "a version-1 draft (exam fields, before the exam session)",
      JSON.stringify({ v: 1, owner: "user-a", draft: { ...typed(), examName: "", targetDifficulty: "" } }),
    ],
    [
      "a bad note",
      JSON.stringify({ v: V, owner: "user-a", draft: { ...typed(), chunks: [{ chunkId: 1 }] } }),
    ],
  ])("ignores and removes a stored value that is %s", (_why, raw) => {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, raw);
    expect(draftStore.read("user-a")).toBeNull();
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it("reading as another user does not remove the owner's valid draft", () => {
    draftStore.save("user-a", typed());
    expect(draftStore.read("user-b")).toBeNull();
    expect(draftStore.read("user-a")?.stem).toBe("Which service stores objects?");
  });
});
