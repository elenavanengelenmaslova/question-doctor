import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { InspectionRequest } from "../src/domain/types";
import { SESSION_STORAGE_KEY } from "../src/entry/sessionStore";
import { PHONE_QUERY } from "../src/entry/useExamSheet";
import { fill, LEXICON, type ThemeId } from "../src/themes/lexicon";
import { fixtures, renderWith, scriptedClient } from "./helpers";

/** Task 3.2 (Req 8.3): the exam session panel beside the form, and the bottom sheet on phones. */
const L = LEXICON.containment;

/** A viewport: `phone` makes PHONE_QUERY match; listeners get "change" when `resize` is called. */
function viewport(phone: boolean) {
  let matches = phone;
  const listeners = new Set<() => void>();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((q: string) => ({
      get matches() {
        return q === PHONE_QUERY && matches;
      },
      media: q,
      addEventListener: (_: string, f: () => void) => listeners.add(f),
      removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    })),
  });
  return {
    resize(toPhone: boolean) {
      matches = toPhone;
      act(() => listeners.forEach((f) => f()));
    },
  };
}

afterEach(() => {
  Reflect.deleteProperty(window, "matchMedia");
  document.documentElement.style.overflow = "";
});

function mount(theme: ThemeId = "containment") {
  const sent: InspectionRequest[] = [];
  const { client } = scriptedClient([fixtures.repaired]);
  const start = client.start;
  client.start = async (r) => {
    sent.push(r);
    return start(r);
  };
  const user = userEvent.setup();
  const view = renderWith(<App client={client} />, { theme });
  return { user, sent, view };
}

const preset = () => screen.getByLabelText(L.examLabel) as HTMLSelectElement;
const level = () => screen.getByLabelText(L.levelLabel) as HTMLSelectElement;

describe("side panel (wide screens)", () => {
  it("is a labelled complementary region with the theme's words, not a dialog", async () => {
    viewport(false);
    mount("pro");
    const panel = await screen.findByRole("complementary", { name: LEXICON.pro.sessionTitle });
    expect(within(panel).getByText(LEXICON.pro.sessionHint)).toBeInTheDocument();
    expect(within(panel).getByRole("option", { name: LEXICON.pro.examNone })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: LEXICON.pro.sessionDone })).not.toBeInTheDocument();
  });

  it("a preset fills name, code and level; the chip shows the exam; 'saved' is announced", async () => {
    viewport(false);
    const { user } = mount();
    await screen.findByRole("complementary", { name: L.sessionTitle });
    expect(screen.getByTestId("session-chip")).toHaveTextContent(L.sessionNone);
    await user.selectOptions(preset(), "MLA-C01");
    expect(level().value).toBe("ASSOCIATE");
    expect(screen.getByTestId("session-chip")).toHaveTextContent(
      "AWS Certified Machine Learning Engineer – Associate · MLA-C01",
    );
    // the panel's own status (the progress live region is always mounted too, empty while idle)
    const panel = screen.getByRole("complementary", { name: L.sessionTitle });
    expect(within(panel).getByRole("status")).toHaveTextContent(L.sessionSaved);
    expect(screen.queryByTestId("exam-other")).not.toBeInTheDocument();
  });

  it("'Other…' reveals name and code (focus moves to the name); level 'Other…' reveals a text field", async () => {
    viewport(false);
    const { user } = mount();
    await screen.findByRole("complementary");
    await user.selectOptions(preset(), "other");
    const name = screen.getByLabelText(L.examNameLabel);
    expect(name).toHaveFocus();
    await user.type(name, "Grade 10 biology final");
    await user.type(screen.getByLabelText(new RegExp(`^${L.examCodeLabel}`)), "BIO-101");
    expect(screen.getByTestId("session-chip")).toHaveTextContent("Grade 10 biology final · BIO-101");

    await user.selectOptions(level(), "other");
    const text = screen.getByLabelText(L.levelTextLabel);
    expect(text).toHaveFocus();
    expect(text).toHaveAccessibleDescription(L.levelTextHint);
  });

  it("shows a limit error live, and blocks the submit", async () => {
    viewport(false);
    const { user, sent } = mount();
    await user.selectOptions(await screen.findByLabelText(L.sampleLabel), "wrong-key");
    await user.selectOptions(preset(), "other");
    const code = screen.getByLabelText(new RegExp(`^${L.examCodeLabel}`));
    await user.click(code);
    await user.paste("x".repeat(51));
    expect(code).toHaveAccessibleDescription(fill(L.errTooLong, { max: 50 }));
    await user.click(screen.getByRole("button", { name: L.next }));
    await user.click(screen.getByRole("button", { name: L.submit }));
    expect(sent).toHaveLength(0);
    expect(code).toHaveFocus(); // the chip's panel field, beside the form
  });

  it("the session goes with the question and stays for the next one; the chip moves focus to the panel", async () => {
    viewport(false);
    const { user, sent } = mount();
    await user.selectOptions(await screen.findByLabelText(L.sampleLabel), "wrong-key");
    await user.selectOptions(preset(), "AIF-C01");
    await user.click(screen.getByTestId("session-chip"));
    expect(preset()).toHaveFocus();
    await user.click(screen.getByRole("button", { name: L.next }));
    await user.click(screen.getByRole("button", { name: L.submit }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.examContext).toMatchObject({
      examName: "AWS Certified AI Practitioner",
      examCode: "AIF-C01",
      targetDifficulty: "FOUNDATIONAL",
    });
    expect(JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY)!).session.preset).toBe("AIF-C01");
  });

  it("sign out removes the stored session", async () => {
    viewport(false);
    const { user } = mount();
    await screen.findByRole("complementary");
    await user.selectOptions(preset(), "CLF-C02");
    await user.click(screen.getByRole("button", { name: L.signOut }));
    await waitFor(() => expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull());
  });
});

describe("bottom sheet (phones, ≤ 760 px)", () => {
  async function openSheet() {
    const { user } = mount();
    const chip = await screen.findByTestId("session-chip");
    expect(chip).toHaveAttribute("aria-haspopup", "dialog");
    expect(chip).toHaveAttribute("aria-expanded", "false");
    await user.click(chip);
    const dialog = screen.getByRole("dialog", { name: L.sessionTitle });
    return { user, chip, dialog };
  }

  it("opens as a modal dialog from the chip, focuses its first field and locks the page scroll", async () => {
    viewport(true);
    const { chip, dialog } = await openSheet();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(chip).toHaveAttribute("aria-expanded", "true");
    expect(preset()).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe("hidden");
  });

  it("keeps Tab inside the sheet in both directions", async () => {
    viewport(true);
    const { user, dialog } = await openSheet();
    const done = within(dialog).getByRole("button", { name: L.sessionDone });
    await user.tab({ shift: true });
    expect(done).toHaveFocus();
    await user.tab();
    expect(preset()).toHaveFocus();
  });

  it("Esc closes it, gives focus back to the chip and unlocks the scroll", async () => {
    viewport(true);
    const { user, chip } = await openSheet();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(chip).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("Done closes it with the choice kept", async () => {
    viewport(true);
    const { user, chip } = await openSheet();
    await user.selectOptions(preset(), "SAP-C02");
    await user.click(screen.getByRole("button", { name: L.sessionDone }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(chip).toHaveFocus();
    expect(chip).toHaveTextContent("SAP-C02");
  });

  it("a submit blocked by a session field opens the sheet on that field", async () => {
    viewport(true);
    const { user } = await openSheet();
    await user.selectOptions(preset(), "other");
    await user.click(screen.getByLabelText(L.examNameLabel));
    await user.paste("x".repeat(201));
    await user.keyboard("{Escape}");
    await user.selectOptions(screen.getByLabelText(L.sampleLabel), "wrong-key");
    await user.click(screen.getByRole("button", { name: L.next }));
    await user.click(screen.getByRole("button", { name: L.submit }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(L.examNameLabel)).toHaveFocus();
  });

  it("growing past the breakpoint closes the sheet", async () => {
    const vp = viewport(true);
    await openSheet();
    vp.resize(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: L.sessionTitle })).toBeInTheDocument();
  });
});
