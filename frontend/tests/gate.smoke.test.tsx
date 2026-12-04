import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import type { AuthService } from "../src/auth/session";
import { fixtures, QUESTION_LABEL, renderWith, scriptedClient, signedOutAuth } from "./helpers";

/** Smoke tests for the Gate (task 1.6 part 1); the full suite comes in part 2. */
const signUpOn = async () => ({ signUp: true, google: false, narrator: false });

function counting(base: AuthService) {
  const calls = { signIn: 0, signUp: 0 };
  const service: AuthService = {
    ...base,
    signInWithPassword: (e, p) => {
      calls.signIn++;
      return base.signInWithPassword(e, p);
    },
    signUpWithPassword: (e, p, c) => {
      calls.signUp++;
      return base.signUpWithPassword(e, p, c);
    },
  };
  return { service, calls };
}

describe("Gate (smoke)", () => {
  it("renders the title, the fields and three door submit buttons", async () => {
    const { client } = scriptedClient([fixtures.repaired]);
    renderWith(<App client={client} loadConfig={signUpOn} />, { auth: signedOutAuth() });
    expect(
      await screen.findByRole("heading", { name: "Who will examine your question tonight?" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    for (const name of ["Containment Lab", "Mad Scientist", "Professional"]) {
      expect(screen.getByRole("button", { name: `Sign in: ${name} theme` })).toHaveAttribute(
        "type",
        "submit",
      );
    }
    expect(await screen.findByRole("radio", { name: "Create an account" })).toBeInTheDocument();
  });

  it("an empty submit names the missing field and calls no auth backend", async () => {
    const { client } = scriptedClient([fixtures.repaired]);
    const { service, calls } = counting(signedOutAuth());
    const user = userEvent.setup();
    renderWith(<App client={client} loadConfig={signUpOn} />, { auth: service });
    await user.click(await screen.findByRole("button", { name: "Sign in: Mad Scientist theme" }));
    const email = screen.getByLabelText("Email");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAccessibleDescription("Enter your email address.");
    expect(email).toHaveFocus();
    expect(calls.signIn).toBe(0);
  });

  it("a door signs in and applies its theme", async () => {
    const { client } = scriptedClient([fixtures.repaired]);
    const user = userEvent.setup();
    renderWith(<App client={client} loadConfig={signUpOn} />, { auth: signedOutAuth() });
    await user.type(await screen.findByLabelText("Email"), "demo@example.test");
    await user.type(screen.getByLabelText("Password"), "right");
    await user.click(screen.getByRole("button", { name: "Sign in: Professional theme" }));
    await waitFor(() => expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument());
    expect(document.documentElement.dataset.theme).toBe("pro");
    expect(window.localStorage.getItem("qd.theme")).toBe("pro");
  });

  it("sign-up shows 'Check your email' with a resend that waits", async () => {
    const { client } = scriptedClient([fixtures.repaired]);
    const { service, calls } = counting(signedOutAuth());
    const user = userEvent.setup();
    renderWith(<App client={client} loadConfig={signUpOn} />, { auth: service });
    await user.click(await screen.findByRole("radio", { name: "Create an account" }));
    await user.type(screen.getByLabelText("Email"), "new@example.test");
    await user.type(screen.getByLabelText("Password"), "twelve-chars-ok");
    await user.type(screen.getByLabelText("Confirm password"), "twelve-chars-ok");
    await user.click(screen.getByRole("button", { name: "Create account: Containment Lab theme" }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toHaveFocus();
    expect(screen.getByTestId("gate-check-address")).toHaveTextContent("new@example.test");
    const resend = screen.getByTestId("gate-resend");
    expect(resend).toHaveAttribute("aria-disabled", "true");
    expect(resend).toHaveTextContent(/Resend the link \(60 s\)/);
    expect(calls.signUp).toBe(1);
    expect(screen.queryByLabelText(QUESTION_LABEL)).not.toBeInTheDocument();
  });
});
