import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { httpInspectionClient, RequestError, type InspectionClient } from "../src/api/client";
import { App } from "../src/App";
import { LEXICON } from "../src/themes/lexicon";
import { fixtures, markName, QUESTION_LABEL, renderWith, scriptedClient, signedOutAuth } from "./helpers";

const running = (id: string) => ({ inspectionId: id, status: "RUNNING" as const });
const noSignUpConfig = async () => ({ signUp: false, google: false, narrator: false });

const L = LEXICON.containment;

/** Step 1 → step 2 (Req 8.1): the Next button. */
async function toAnswers(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: L.next }));
}

async function submitSample(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(await screen.findByLabelText("Load an example question"), "wrong-key");
  await toAnswers(user);
  await user.click(screen.getByRole("button", { name: L.submit }));
}

describe("A: question submission", () => {
  it("step 1 cannot be left without a question; nothing is sent", async () => {
    const { client, calls } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    expect(await screen.findByLabelText(QUESTION_LABEL)).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("button", { name: L.submit })).not.toBeInTheDocument();
    await toAnswers(user);
    expect(screen.getByRole("alert")).toHaveTextContent(`${L.errOneField} ${L.errNothingSent}`);
    expect(screen.getByText(L.errEmptyQuestion)).toBeInTheDocument();
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveFocus();
    expect(screen.getByTestId("entry-step-2")).not.toBeVisible();
    expect(calls.start).toBe(0);
  });

  it("step 2 shows its errors on submit, sends nothing, and Back keeps the question", async () => {
    const { client, calls } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await user.type(await screen.findByLabelText(QUESTION_LABEL), "Which service stores objects?");
    await toAnswers(user);
    expect(screen.getByTestId("entry-step-1")).not.toBeVisible();
    expect(screen.getByLabelText("Answer A")).toHaveFocus();
    expect(screen.queryByText(L.errTooFewAnswers)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: L.submit }));
    expect(screen.getByText(L.errTooFewAnswers)).toBeInTheDocument();
    expect(calls.start).toBe(0);
    await user.click(screen.getByRole("button", { name: L.back }));
    expect(screen.getByLabelText(QUESTION_LABEL)).toBeVisible();
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveValue("Which service stores objects?");
  });

  it("single answer: marking another option moves the key", async () => {
    const { client } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await user.selectOptions(await screen.findByLabelText("Load an example question"), "wrong-key");
    await toAnswers(user);
    const radios = screen.getAllByRole("radio", { name: markName() });
    await user.click(radios[0]!);
    expect(radios[0]).toBeChecked();
    expect(radios[2]).not.toBeChecked();
  });

  it("multiple answer allows several keys", async () => {
    const { client } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await user.click(await screen.findByLabelText(/Multiple answer/));
    await user.type(screen.getByLabelText(QUESTION_LABEL), "Which two?");
    await toAnswers(user);
    const boxes = screen.getAllByRole("checkbox", { name: markName() });
    await user.click(boxes[0]!);
    await user.click(boxes[1]!);
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).toBeChecked();
  });
});

describe("B + C + D: progress, findings, repair", () => {
  it("polls until COMPLETED and shows the backend verdict, findings, proposal and revalidation", async () => {
    const id = fixtures.repaired.inspectionId;
    const { client, calls } = scriptedClient([running(id), fixtures.repaired], id);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await submitSample(user);
    expect(await screen.findByTestId("inspection-id")).toHaveTextContent(id);
    expect(await screen.findByTestId("verdict-raw", {}, { timeout: 4000 })).toHaveTextContent("REPAIRED");
    expect(calls.start).toBe(1);
    expect(calls.get).toBe(2);
    expect(screen.getByTestId("overview").querySelectorAll("[data-dimension]").length).toBe(
      fixtures.repaired.report!.review!.assessments.length,
    );
    expect(screen.getByTestId("original-question")).toHaveTextContent(
      fixtures.repaired.report!.original.stem,
    );
    expect(screen.getByTestId("proposed-question")).toBeInTheDocument();
    expect(within(screen.getByTestId("revalidation")).getByText("VALID")).toBeInTheDocument();
    expect(screen.getByTestId("unresolved-findings")).toBeInTheDocument();
  });

  it("an inspection that FAILED is an inspection failure, not a request error, and shows no verdict", async () => {
    const { client } = scriptedClient([fixtures.failed]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await submitSample(user);
    const alert = await screen.findByTestId("inspection-failed");
    expect(alert).toHaveTextContent("failed");
    expect(alert).toHaveTextContent("TIMEOUT");
    expect(screen.queryByTestId("request-error")).not.toBeInTheDocument();
    expect(screen.queryByTestId("verdict")).not.toBeInTheDocument();
  });

  it("a rejected request is a request error with the backend's message, and nothing is polled", async () => {
    const client: InspectionClient = {
      start: async () => {
        throw new RequestError("invalid", 400, "SINGLE_ANSWER questions require exactly one correct option.");
      },
      get: async () => {
        throw new Error("must not be called");
      },
    };
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await submitSample(user);
    const alert = await screen.findAllByRole("alert");
    expect(alert.some((a) => /exactly one correct option/.test(a.textContent ?? ""))).toBe(true);
    expect(screen.getByText(/HTTP 400/)).toBeInTheDocument();
    expect(screen.queryByTestId("inspection-failed")).not.toBeInTheDocument();
  });

  it("UNRESOLVED shows the structural violations of the proposal", async () => {
    const { client } = scriptedClient([fixtures.unresolved]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await submitSample(user);
    expect(await screen.findByTestId("verdict-raw")).toHaveTextContent("UNRESOLVED");
    expect(screen.getByTestId("structural-violations")).toHaveTextContent("MULTIPLE_CHOICE_NOT_ONE_CORRECT");
  });

  it("REVIEW_ONLY says no proposal was made", async () => {
    const { client } = scriptedClient([fixtures.reviewOnly]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await submitSample(user);
    expect(await screen.findByTestId("verdict-raw")).toHaveTextContent("REVIEW_ONLY");
    expect(screen.getByTestId("no-proposal")).toBeInTheDocument();
  });

  // Req 5.1: the proxy's per-user start limit answers 429. Through the real HTTP client (fetch
  // stubbed with the proxy's own answer), every theme shows the request error with the proxy's
  // plain message and the status; nothing is polled and the user stays on the exam screen.
  it.each(["containment", "mad", "pro"] as const)(
    "%s: a 429 on start shows the proxy's limit message, and nothing is polled",
    async (theme) => {
      const T = LEXICON[theme];
      const limit = "You have started the maximum number of inspections for now. Please try again later.";
      const seen: string[] = [];
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(`${init?.method ?? "GET"} ${String(input)}`);
        return new Response(JSON.stringify({ error: limit }), {
          status: 429,
          headers: { "content-type": "application/json" },
        });
      });
      try {
        const user = userEvent.setup();
        renderWith(<App client={httpInspectionClient()} loadConfig={noSignUpConfig} />, { theme });
        await user.selectOptions(await screen.findByLabelText(T.sampleLabel), "wrong-key");
        await user.click(screen.getByRole("button", { name: T.next }));
        await user.click(screen.getByRole("button", { name: T.submit }));
        const alert = await screen.findByTestId("request-error");
        expect(alert).toHaveTextContent(T.requestFailed);
        expect(alert).toHaveTextContent(limit);
        expect(alert).toHaveTextContent("HTTP 429");
        expect(within(alert).queryByRole("button", { name: T.signInAgain })).not.toBeInTheDocument();
        expect(screen.queryByTestId("inspection-failed")).not.toBeInTheDocument();
        expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument();
        expect(seen).toEqual(["POST /api/inspections"]);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it("restores the inspection from ?inspection= after a reload", async () => {
    window.history.replaceState(null, "", `/?inspection=${fixtures.repaired.inspectionId}`);
    const { client, calls } = scriptedClient([fixtures.repaired]);
    renderWith(<App client={client} />);
    expect(await screen.findByTestId("verdict-raw")).toHaveTextContent("REPAIRED");
    expect(calls.start).toBe(0);
  });
});

/** A tab's accessible name: its label, then its count when it has one. */
const tabName = (label: string) => new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( \\d+)?$`);

describe("E: theme switching", () => {
  it("changes labels and data-theme but keeps the same inspection data, with no extra API call", async () => {
    const { client, calls } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} />);
    await submitSample(user);
    await screen.findByTestId("verdict-raw");
    const getsBefore = calls.get;
    const verdictBefore = screen.getByTestId("verdict-raw").textContent;
    expect(screen.getByRole("tab", { name: tabName(LEXICON.containment.tabFindings) })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: tabName(LEXICON.containment.tabFix) }));

    await user.click(screen.getByRole("button", { name: "Mad Scientist" }));
    expect(document.documentElement.dataset.theme).toBe("mad");
    expect(screen.getByRole("tab", { name: tabName(LEXICON.mad.tabFindings) })).toBeInTheDocument();
    // the selected tab survives the switch
    expect(screen.getByRole("heading", { name: LEXICON.mad.factRecheck })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Professional" }));
    expect(document.documentElement.dataset.theme).toBe("pro");
    expect(screen.getByRole("tab", { name: tabName(LEXICON.pro.tabFindings) })).toBeInTheDocument();

    expect(screen.getByTestId("verdict-raw").textContent).toBe(verdictBefore);
    expect(screen.getByTestId("inspection-id")).toHaveTextContent(fixtures.repaired.inspectionId);
    expect(calls.get).toBe(getsBefore);
    expect(calls.start).toBe(1);
  });
});

describe("sign-in", () => {
  it("shows the Gate when signed out, reports a wrong password, then shows the form", async () => {
    const { client } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} loadConfig={noSignUpConfig} />, { auth: signedOutAuth() });
    await user.type(await screen.findByLabelText("Email"), "demo@example.test");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in: Containment Lab theme" }));
    expect(await screen.findByText("That email and password do not match.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("demo@example.test");
    await user.type(screen.getByLabelText("Password"), "right");
    await user.click(screen.getByRole("button", { name: "Sign in: Containment Lab theme" }));
    await waitFor(() => expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument());
  });

  // Req 1.5: a visit with a session skips the Gate and opens the exam screen in the stored theme.
  it("a signed-in visit skips the Gate and opens the exam screen in the last theme", async () => {
    window.localStorage.setItem("qd.theme", "mad");
    const { client } = scriptedClient([fixtures.repaired]);
    renderWith(<App client={client} loadConfig={noSignUpConfig} />); // signed in, no theme override
    expect(await screen.findByLabelText(QUESTION_LABEL)).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("mad");
    expect(screen.getByRole("button", { name: LEXICON.mad.next })).toBeInTheDocument();
  });
});
