import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AMPLIFY_FUNCTION_TIMEOUT_MS, NARRATE_ROUTE_BUDGET_MS } from "../server/config";
import {
  httpNarrationLoader,
  NARRATION_CLIENT_TIMEOUT_MS,
  narratedItems,
  type NarratedTheme,
  type NarrationLoader,
  type NarrationOutcome,
} from "../src/api/narrate";
import { App } from "../src/App";
import type { InspectionStatusResponse } from "../src/domain/types";
import { Results } from "../src/results/Results";
import { toResultsView } from "../src/results/resultsView";
import { ThemeProvider, useTheme } from "../src/themes/ThemeContext";
import { GATE_TEXT, LEXICON, type ThemeId } from "../src/themes/lexicon";
import { fixtures, renderWith, scriptedClient, signedInAuth } from "./helpers";
import liveRepaired from "./fixtures/live-repaired.json";

/**
 * Task 5.2 (Req 10.6–10.7): useNarration + the narrator bar. The narrate call is injected, so no
 * network: the loader stands in for POST /api/narrate exactly as httpNarrationLoader sorts its
 * answers (tested separately below with a stubbed fetch).
 */
const live = liveRepaired as unknown as InspectionStatusResponse;
const ID = live.inspectionId;

/** The narrator ids the live report gives its feedback texts (from the view model, as rendered). */
function narrationIds(): string[] {
  return [
    ...new Set(
      [...document.querySelectorAll("[data-narration-id]")].map((e) => e.getAttribute("data-narration-id")!),
    ),
  ];
}
const narratedText = (theme: NarratedTheme, id: string) => `Narrated ${theme} note for ${id}.`;
const allNarrated = (theme: NarratedTheme, ids: string[]): Record<string, string> =>
  Object.fromEntries(ids.map((id) => [id, narratedText(theme, id)]));

/** Every slot's text, by element order (the whole results section, all tabs, hidden ones too). */
const slotTexts = () => [...document.querySelectorAll("[data-narration-id]")].map((e) => e.textContent);
/** Text outside the narratable slots (question, options, corrected question, verdicts, codes, ids). */
function textOutsideSlots(): string {
  const clone = screen.getByTestId("results").cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-narration-id], [data-testid=narrator-bar]").forEach((e) => e.remove());
  return clone.textContent ?? "";
}

/** The narrator bar's own live region (the results footer has another status region). */
const barStatus = () => within(screen.getByTestId("narrator-bar")).getByRole("status");

function ThemeButtons() {
  const { setTheme } = useTheme();
  return (
    <>
      {(["containment", "mad", "pro"] as ThemeId[]).map((t) => (
        <button key={t} type="button" data-testid={`switch-${t}`} onClick={() => setTheme(t)} />
      ))}
    </>
  );
}

function renderResults(
  load: NarrationLoader,
  {
    theme = "containment",
    narrator = true,
    response = live,
    onSessionExpired,
  }: {
    theme?: ThemeId;
    narrator?: boolean;
    response?: InspectionStatusResponse;
    onSessionExpired?: () => void;
  } = {},
) {
  return render(
    <ThemeProvider initial={theme}>
      <ThemeButtons />
      <Results
        view={toResultsView(response)}
        narrator={narrator}
        loadNarration={load}
        onSessionExpired={onSessionExpired}
      />
    </ThemeProvider>,
  );
}

/** Original slot texts and the ids, read from a render without narration. */
function originals() {
  const view = renderResults(async () => ({ kind: "unavailable" }), { narrator: false });
  const result = { ids: narrationIds(), texts: slotTexts(), outside: textOutsideSlots() };
  view.unmount();
  return result;
}

/** A loader whose answers the test releases by hand. */
function deferredLoader() {
  const calls: {
    id: string;
    theme: NarratedTheme;
    signal: AbortSignal;
    resolve: (o: NarrationOutcome) => void;
  }[] = [];
  const load: NarrationLoader = (id, theme, signal) =>
    new Promise((resolve) => calls.push({ id, theme, signal, resolve }));
  return { load, calls };
}

describe("useNarration: when a request is made", () => {
  it("makes none for Professional: no bar, original wording", async () => {
    const load = vi.fn<NarrationLoader>();
    renderResults(load, { theme: "pro" });
    await act(async () => {});
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByTestId("narrator-bar")).not.toBeInTheDocument();
    expect(document.querySelector("[data-narrated]")).toBeNull();
  });

  it("makes none when the narrator flag is off", async () => {
    const load = vi.fn<NarrationLoader>();
    renderResults(load, { narrator: false });
    await act(async () => {});
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByTestId("narrator-bar")).not.toBeInTheDocument();
  });

  it("makes none while the inspection is not COMPLETED", async () => {
    const load = vi.fn<NarrationLoader>();
    renderResults(load, { response: { inspectionId: ID, status: "RUNNING" } });
    await act(async () => {});
    expect(load).not.toHaveBeenCalled();
  });

  it("asks once per (inspection, theme); switching back to a voice already fetched asks nothing", async () => {
    const { ids } = originals();
    const load = vi.fn<NarrationLoader>(async (_id, theme) => ({
      kind: "ok",
      items: allNarrated(theme, ids),
    }));
    const user = userEvent.setup();
    renderResults(load);
    await screen.findByText(LEXICON.containment.narratedOn, { exact: false });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]!.slice(0, 2)).toEqual([ID, "containment"]);

    await user.click(screen.getByTestId("switch-mad"));
    await screen.findByText(LEXICON.mad.narratedOn, { exact: false });
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1]!.slice(0, 2)).toEqual([ID, "mad"]);

    await user.click(screen.getByTestId("switch-pro"));
    expect(screen.queryByTestId("narrator-bar")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("switch-containment"));
    expect(screen.getAllByText(narratedText("containment", ids[0]!)).length).toBeGreaterThan(0);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("useNarration: stale answers", () => {
  it("aborts and ignores the old voice after a theme switch", async () => {
    const { ids } = originals();
    const { load, calls } = deferredLoader();
    const user = userEvent.setup();
    renderResults(load);
    await waitFor(() => expect(calls).toHaveLength(1));
    await user.click(screen.getByTestId("switch-mad"));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(calls[1]!.signal.aborted).toBe(false);

    await act(async () => calls[0]!.resolve({ kind: "ok", items: allNarrated("containment", ids) }));
    expect(screen.queryByText(narratedText("containment", ids[0]!))).not.toBeInTheDocument();
    expect(screen.getByTestId("narrator-bar")).toHaveAttribute("data-status", "loading");

    await act(async () => calls[1]!.resolve({ kind: "ok", items: allNarrated("mad", ids) }));
    expect(screen.getAllByText(narratedText("mad", ids[0]!)).length).toBeGreaterThan(0);
  });
});

describe("narrator bar and the narrated slots", () => {
  it("swaps narrated texts into the narratable slots only; the toggle shows the original exactly", async () => {
    const before = originals();
    const user = userEvent.setup();
    renderResults(async () => ({ kind: "ok", items: allNarrated("containment", before.ids) }));
    const bar = await screen.findByTestId("narrator-bar");
    await waitFor(() => expect(bar).toHaveAttribute("data-status", "ready"));
    expect(bar).toHaveAttribute("data-wording", "narrated");
    expect(barStatus()).toHaveTextContent(LEXICON.containment.narratedOn);

    // every slot is narrated; nothing outside a slot changed (question, options, proposal, verdicts)
    for (const el of document.querySelectorAll("[data-narration-id]"))
      expect(el.textContent).toContain(`Narrated containment note for`);
    expect(textOutsideSlots()).toBe(before.outside);
    expect(textOutsideSlots()).not.toContain("Narrated");
    expect(textOutsideSlots()).toContain("REPAIRED");

    const toggle = screen.getByRole("button", { name: LEXICON.containment.showOriginal });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(bar).toHaveAttribute("data-wording", "original");
    expect(barStatus()).toHaveTextContent(LEXICON.containment.narratedOff);
    expect(slotTexts()).toEqual(before.texts);
    expect(document.querySelector("[data-narrated]")).toBeNull();
  });

  it("keeps the original wording for fallen-back items", async () => {
    const before = originals();
    const [kept, ...rest] = before.ids;
    const fetchImpl = vi.fn(async () =>
      Response.json({
        theme: "containment",
        items: { ...allNarrated("containment", rest), [kept!]: "server copy of the original" },
        fellBack: [kept],
      }),
    ) as unknown as typeof fetch;
    renderResults(httpNarrationLoader("/api", fetchImpl));
    await waitFor(() => expect(screen.getByTestId("narrator-bar")).toHaveAttribute("data-status", "ready"));
    const keptEls = document.querySelectorAll(`[data-narration-id="${kept}"]`);
    expect(keptEls.length).toBeGreaterThan(0);
    for (const el of keptEls) expect(el).not.toHaveAttribute("data-narrated");
    expect(screen.queryByText("server copy of the original")).not.toBeInTheDocument();
    expect(document.querySelectorAll("[data-narrated]").length).toBeGreaterThan(0);
  });

  it("says narration is unavailable when every item fell back", async () => {
    const before = originals();
    renderResults(async () => ({ kind: "ok", items: {} }));
    await waitFor(() =>
      expect(screen.getByTestId("narrator-bar")).toHaveAttribute("data-status", "unavailable"),
    );
    expect(slotTexts()).toEqual(before.texts);
  });

  it.each([
    [409, "unavailable", LEXICON.mad.narrationUnavailable],
    [503, "unavailable", LEXICON.mad.narrationUnavailable],
    [502, "unavailable", LEXICON.mad.narrationUnavailable],
    [429, "limited", LEXICON.mad.narrationLimited],
  ] as const)("HTTP %i: original wording with a plain note, no toggle", async (status, kind, note) => {
    const before = originals();
    const fetchImpl = (async () => Response.json({ error: "x" }, { status })) as unknown as typeof fetch;
    renderResults(httpNarrationLoader("/api", fetchImpl), { theme: "mad" });
    const bar = await screen.findByTestId("narrator-bar");
    await waitFor(() => expect(bar).toHaveAttribute("data-status", kind));
    expect(barStatus()).toHaveTextContent(note);
    expect(screen.queryByTestId("narrator-toggle")).not.toBeInTheDocument();
    expect(slotTexts()).toEqual(before.texts);
  });

  it("shows a polite 'narrating' status while the request is out", async () => {
    const { load } = deferredLoader();
    renderResults(load, { theme: "mad" });
    await screen.findByTestId("narrator-bar");
    const status = barStatus();
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent(LEXICON.mad.narrating);
  });

  it("calls onSessionExpired on a 401 and shows no narrated text", async () => {
    const onSessionExpired = vi.fn();
    const fetchImpl = (async () => Response.json({ error: "x" }, { status: 401 })) as unknown as typeof fetch;
    renderResults(httpNarrationLoader("/api", fetchImpl), { onSessionExpired });
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(document.querySelector("[data-narrated]")).toBeNull();
  });
});

describe("httpNarrationLoader", () => {
  it("sends only the inspection id and the theme", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ theme: "mad", items: {}, fellBack: [] }));
    await httpNarrationLoader("/api", fetchImpl as unknown as typeof fetch)(
      ID,
      "mad",
      new AbortController().signal,
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/narrate");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ inspectionId: ID, theme: "mad" });
  });

  it("drops fallen-back ids and non-string texts", () => {
    expect(narratedItems({ items: { a: "x", b: "y", c: 3, d: " " }, fellBack: ["b"] })).toEqual({ a: "x" });
    expect(narratedItems({ items: [] })).toBeUndefined();
    expect(narratedItems(null)).toBeUndefined();
  });

  /** A fetch that answers only by rejecting when its signal aborts (a request that never returns). */
  const hangingFetch = (async (_url: string, init: RequestInit) =>
    new Promise((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
    })) as unknown as typeof fetch;

  it("gives up after its own timeout with unavailable, so the original wording stays (C1)", async () => {
    const outcome = await httpNarrationLoader("/api", hangingFetch, 20)(
      ID,
      "containment",
      new AbortController().signal,
    );
    expect(outcome).toEqual({ kind: "unavailable" });
  });

  it("still throws when the caller aborts", async () => {
    const caller = new AbortController();
    const pending = httpNarrationLoader("/api", hangingFetch, 60000)(ID, "mad", caller.signal);
    caller.abort();
    await expect(pending).rejects.toBeDefined();
  });

  it("waits longer than the server's route budget and less than the platform cut-off (C1)", () => {
    expect(NARRATION_CLIENT_TIMEOUT_MS).toBeGreaterThan(NARRATE_ROUTE_BUDGET_MS);
    expect(NARRATION_CLIENT_TIMEOUT_MS).toBeLessThan(AMPLIFY_FUNCTION_TIMEOUT_MS);
  });

  it("treats a network error as unavailable", async () => {
    const fetchImpl = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    expect(
      await httpNarrationLoader("/api", fetchImpl)(ID, "containment", new AbortController().signal),
    ).toEqual({
      kind: "unavailable",
    });
  });
});

describe("App wiring", () => {
  it("a narrate 401 while signed in returns to the Gate", async () => {
    window.history.replaceState(null, "", `/?inspection=${ID}`);
    const { client } = scriptedClient([live], ID);
    const loadNarration = vi.fn<NarrationLoader>(async () => ({ kind: "unauthorized" }));
    let signedIn = true;
    const auth = {
      ...signedInAuth,
      current: async () => (signedIn ? { id: "u", email: "demo@example.test" } : null),
      signOut: async () => {
        signedIn = false;
      },
    };
    renderWith(<App client={client} loadConfig={narratorOn} loadNarration={loadNarration} />, { auth });
    expect(await screen.findByText(GATE_TEXT.sessionExpired)).toBeInTheDocument();
    expect(loadNarration).toHaveBeenCalledWith(ID, "containment", expect.any(AbortSignal));
  });

  it("uses the /api/config narrator flag: off means no request", async () => {
    window.history.replaceState(null, "", `/?inspection=${fixtures.repaired.inspectionId}`);
    const { client } = scriptedClient([fixtures.repaired]);
    const loadNarration = vi.fn<NarrationLoader>();
    renderWith(<App client={client} loadConfig={narratorOff} loadNarration={loadNarration} />);
    await screen.findByTestId("results");
    await act(async () => {});
    expect(loadNarration).not.toHaveBeenCalled();
    expect(screen.queryByTestId("narrator-bar")).not.toBeInTheDocument();
  });
});

const narratorOn = async () => ({ signUp: false, google: false, narrator: true });
const narratorOff = async () => ({ signUp: false, google: false, narrator: false });
