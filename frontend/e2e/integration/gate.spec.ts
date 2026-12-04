import { expect, test, type Page } from "@playwright/test";
import { measureContrast } from "../contrast";
import {
  DOOR_THEMES,
  GATE_TITLE,
  markLocalAccountVerified,
  signInDoor,
  signUpDoor,
  stemField,
  watchPage,
  type DoorTheme,
} from "../support";

/**
 * Browser integration for the Gate (task 1.6; Req 1, 2.1–2.7, 2.10, 6.6; subset of Req 11.2).
 * Built SPA + real local proxy; auth is the local test auth (no Amplify backend in this build), which
 * mirrors the backend's sign-up rules: accounts start unverified, `markLocalAccountVerified` stands in
 * for opening the emailed link. No AWS, no cost.
 */

const PASSWORD = "local-test-password"; // >= 12 characters (sign-up rule)

const DOOR_ID: Record<DoorTheme, string> = {
  "Containment Lab": "containment",
  "Mad Scientist": "mad",
  Professional: "pro",
};

const slug = (theme: DoorTheme) => DOOR_ID[theme];

async function signUp(page: Page, email: string, door: DoorTheme) {
  await page.getByRole("radio", { name: "Create an account" }).check();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: signUpDoor(door) }).click();
}

test.describe("integration: the Gate", () => {
  for (const door of DOOR_THEMES) {
    test(`sign in through the ${door} door opens the exam screen in that theme`, async ({ page }) => {
      const w = watchPage(page);
      await page.goto("/");
      await expect(page.getByRole("heading", { name: GATE_TITLE })).toBeVisible();
      await page.getByLabel("Email").fill(`door-${slug(door)}@local.test`);
      await page.getByLabel("Password").fill("any-password");
      await page.getByRole("button", { name: signInDoor(door) }).click();
      await expect(stemField(page)).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", DOOR_ID[door]);
      expect(await page.evaluate(() => localStorage.getItem("qd.theme"))).toBe(DOOR_ID[door]);
      expect(w.consoleErrors).toEqual([]);
    });

    test(`sign up through the ${door} door: check email, verify, return, sign in`, async ({ page }) => {
      const w = watchPage(page);
      const email = `new-${slug(door)}@local.test`;
      await page.goto("/");
      await signUp(page, email, door);

      const check = page.getByTestId("gate-check-email");
      await expect(check.getByRole("heading", { name: "Check your email" })).toBeFocused();
      await expect(page.getByTestId("gate-check-address")).toContainText(email);
      await expect(page.getByTestId("gate-resend")).toHaveText("Resend the link (60 s)");
      await expect(page.getByTestId("gate-resend")).toHaveAttribute("aria-disabled", "true");
      await expect(stemField(page)).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem("qd.theme"))).toBe(DOOR_ID[door]);

      // The emailed link: the account becomes verified and the browser opens /?verified=1.
      await markLocalAccountVerified(page, email);
      await page.goto("/?verified=1");
      await expect(page.getByText("Email confirmed — sign in")).toBeVisible();
      await expect(page.getByLabel("Email")).toHaveValue(email);
      await expect.poll(() => new URL(page.url()).search).toBe("");

      await page.getByLabel("Password").fill(PASSWORD);
      await page.getByRole("button", { name: signInDoor(door) }).click();
      await expect(stemField(page)).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", DOOR_ID[door]);
      expect(w.consoleErrors).toEqual([]);
    });
  }

  test("an unverified account is refused: no exam screen, no session, a waiting resend", async ({ page }) => {
    const email = "unverified@local.test";
    await page.goto("/");
    await signUp(page, email, "Containment Lab");
    await page.getByRole("button", { name: "Back to sign in" }).click();
    await expect(page.getByLabel("Email")).toHaveValue(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: signInDoor("Mad Scientist") }).click();

    await expect(page.getByRole("alert")).toHaveText(
      "Your email is not verified yet. We sent the link again.",
    );
    await expect(page.getByTestId("gate-resend")).toHaveAttribute("aria-disabled", "true");
    await expect(stemField(page)).toHaveCount(0);
    await expect(page.getByLabel("Password")).toHaveValue("");
    // The refused sign-in left no session: the proxy still answers 401.
    const r = await page.request.post("/api/inspections", { data: { stem: "x" } });
    expect(r.status()).toBe(401);
  });

  test("no Google button with the flags at their defaults (QD_GOOGLE_ENABLED=false)", async ({ page }) => {
    const config = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/config");
    await page.goto("/");
    expect(await (await config).json()).toMatchObject({ google: false });
    // The config has arrived (the sign-up switch depends on it), so the absence is final.
    await expect(page.getByRole("radio", { name: "Create an account" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toHaveCount(0);
  });
  test("the doors are keyboard operable with a visible focus ring", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Email").fill("keys@local.test");
    await page.getByLabel("Password").fill("any-password");
    const madDoor = page.getByRole("button", { name: signInDoor("Mad Scientist") });
    for (let i = 0; i < 6 && !(await madDoor.evaluate((e) => e === document.activeElement)); i++)
      await page.keyboard.press("Tab");
    await expect(madDoor).toBeFocused();
    const ring = await madDoor.evaluate((e) => {
      const s = getComputedStyle(e);
      return { style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor };
    });
    expect(ring).toEqual({ style: "solid", width: "3px", color: "rgb(224, 160, 58)" });
    await page.keyboard.press("Enter");
    await expect(stemField(page)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mad");
  });
});

test.describe("integration: the Gate at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const mode of ["Sign in", "Create an account"] as const) {
    test(`${mode}: the card fits without horizontal scroll`, async ({ page }, info) => {
      await page.goto("/");
      await page.getByRole("radio", { name: mode }).check();
      await expect(page.getByRole("button", { name: /Containment Lab theme/ })).toBeVisible();
      const layout = await page.evaluate(() => {
        const gate = document.querySelector<HTMLElement>(".gate")!;
        const card = document.querySelector<HTMLElement>(".gate-card")!.getBoundingClientRect();
        const doors = Array.from(document.querySelectorAll<HTMLElement>(".gate .door"), (d) =>
          d.getBoundingClientRect(),
        );
        return {
          viewport: window.innerWidth,
          docScroll: document.documentElement.scrollWidth,
          gateScroll: gate.scrollWidth,
          gateClient: gate.clientWidth,
          card: { left: card.left, right: card.right },
          doors: doors.map((d) => ({ left: d.left, right: d.right })),
        };
      });
      expect(layout.docScroll).toBeLessThanOrEqual(layout.viewport);
      expect(layout.gateScroll).toBeLessThanOrEqual(layout.gateClient);
      expect(layout.card.left).toBeGreaterThanOrEqual(0);
      expect(layout.card.right).toBeLessThanOrEqual(layout.viewport);
      for (const d of layout.doors) {
        expect(d.left).toBeGreaterThanOrEqual(layout.card.left);
        expect(d.right).toBeLessThanOrEqual(layout.card.right);
      }
      await page.screenshot({
        path: info.outputPath(`gate-390-${mode.replace(/\s+/g, "-")}.png`),
        fullPage: true,
      });
    });
  }
});

/**
 * WCAG AA text contrast (1.4.3) of everything the Gate renders, measured on the computed styles in
 * the browser. A text colour is checked against every colour its backdrop can show: solid and
 * semi-transparent backgrounds are composited; for a gradient, every stop is tried and the worst one
 * counts. Thresholds: 4.5:1, or 3:1 for large text (>= 24 px, or >= 18.66 px bold).
 * The 'DO NOT OPEN' stencil on the Containment door is part of the door picture (aria-hidden,
 * decorative) and is reported but not held to 1.4.3. Full WCAG validation still needs manual testing
 * with assistive technologies.
 */
test.describe("integration: Gate contrast (WCAG AA)", () => {
  const measure = (page: Page) => measureContrast(page, ".gate *");

  test("every Gate text meets AA in sign-in, create-account, error and check-email states", async ({
    page,
  }, info) => {
    await page.goto("/");
    await expect(page.getByRole("radio", { name: "Create an account" })).toBeVisible();
    const rows = [...(await measure(page))];

    await page.getByRole("radio", { name: "Create an account" }).check();
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: signUpDoor("Containment Lab") }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    rows.push(...(await measure(page)));

    await signUp(page, "contrast@local.test", "Professional");
    await expect(page.getByTestId("gate-check-email")).toBeVisible();
    rows.push(...(await measure(page)));

    const unique = [...new Map(rows.map((r) => [`${r.selector}|${r.text}`, r])).values()];
    await info.attach("gate-contrast.json", {
      body: JSON.stringify(unique, null, 2),
      contentType: "application/json",
    });
    const decorative = (r: (typeof unique)[number]) => r.selector.includes("stencil");
    const failing = unique.filter((r) => !decorative(r) && r.ratio < r.need);
    expect(failing).toEqual([]);
    expect(unique.length).toBeGreaterThan(15);
  });

  // The server flag itself is covered by server/app.test.ts; here /api/config is answered in the
  // browser with google: true so the button can be checked without a second server. Its click goes
  // to the local test auth, which answers like a backend without the Google provider. No Google
  // redirect is followed.
  test("with google: true the button appears, meets AA, and a click without the provider says so", async ({
    page,
  }) => {
    await page.route("**/api/config", (route) =>
      route.fulfill({ json: { signUp: true, google: true, narrator: true } }),
    );
    await page.goto("/");
    const google = page.getByRole("button", { name: "Sign in with Google" });
    await expect(google).toBeVisible();
    await expect(google).toHaveAttribute("type", "button");
    const rows = (await measure(page)).filter((r) => r.text === "Sign in with Google");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.ratio).toBeGreaterThanOrEqual(rows[0]!.need);
    await google.focus();
    expect(await google.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe("solid");
    await google.click();
    await expect(page.getByRole("alert")).toHaveText(
      "Google sign-in is not configured on this deployment yet.",
    );
    await expect(stemField(page)).toHaveCount(0);
    await expect(google).toHaveAttribute("aria-disabled", "false");
  });
  // WCAG 1.4.11 non-text contrast (>= 3:1): the field boundary against the field and the card, and
  // the focus ring against the card it is drawn over.
  for (const lastTheme of ["containment", "mad", "pro"]) {
    test(`after the ${lastTheme} theme, the fields look the same`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("qd.theme", t), lastTheme);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", lastTheme);
      const look = await page.getByLabel("Email").evaluate((e) => {
        const s = getComputedStyle(e);
        return [s.borderTopColor, s.backgroundColor, s.color, s.borderTopLeftRadius];
      });
      expect(look).toEqual(["rgb(107, 107, 120)", "rgb(10, 10, 14)", "rgb(233, 236, 228)", "0px"]);
    });
  }

  // No theme rule reaches the Gate: every element's computed look is the same after each theme
  // (a past bug let the shell's heading font and corner radius leak in).
  test("the whole Gate renders the same after every theme", async ({ page }) => {
    const looks: string[][] = [];
    for (const lastTheme of ["containment", "mad", "pro"]) {
      await page.addInitScript((t) => localStorage.setItem("qd.theme", t), lastTheme);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", lastTheme);
      await expect(page.getByRole("radio", { name: "Create an account" })).toBeVisible();
      looks.push(
        await page.evaluate(() =>
          Array.from(document.querySelectorAll(".gate, .gate *"), (e) => {
            const s = getComputedStyle(e);
            const props = [s.fontFamily, s.fontSize, s.fontWeight, s.color, s.backgroundColor];
            props.push(s.borderTopColor, s.borderRadius, s.textTransform, s.letterSpacing);
            props.push(s.lineHeight, s.margin, s.padding, s.outlineColor);
            return `${e.tagName}.${e.className}|${props.join("|")}`;
          }),
        ),
      );
    }
    expect(looks[1]).toEqual(looks[0]);
    expect(looks[2]).toEqual(looks[0]);
    const h1 = looks[0]!.find((l) => l.startsWith("H1"));
    expect(h1).toContain("system-ui");
  });

  test("a spec-08 stored theme is migrated to qd.theme and the old key removed", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("questiondoctor.theme", "academic"));
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "pro");
    const stored = await page.evaluate(() => [
      localStorage.getItem("qd.theme"),
      localStorage.getItem("questiondoctor.theme"),
    ]);
    expect(stored).toEqual(["pro", null]);
  });
  test("field borders and the focus ring reach 3:1", async ({ page }) => {
    const rgb = (c: string) => (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: string, b: string) => {
      const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p);
      return (x! + 0.05) / (y! + 0.05);
    };
    await page.goto("/");
    const email = page.getByLabel("Email");
    await email.focus();
    const s = await email.evaluate((e) => {
      const own = getComputedStyle(e);
      return {
        border: own.borderTopColor,
        field: own.backgroundColor,
        ring: own.outlineColor,
        ringStyle: own.outlineStyle,
      };
    });
    // The card is semi-transparent over a dark page; its darkest opaque result is close to #0e0e12.
    const card = "rgb(14, 14, 18)";
    expect(s.ringStyle).toBe("solid");
    const seen = JSON.stringify(s);
    expect(ratio(s.border, s.field), seen).toBeGreaterThanOrEqual(3);
    expect(ratio(s.border, card), seen).toBeGreaterThanOrEqual(3);
    expect(ratio(s.ring, card), seen).toBeGreaterThanOrEqual(3);
  });
});
