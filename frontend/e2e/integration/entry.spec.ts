import { expect, test, type Page } from "@playwright/test";
import { fill, LEXICON, type ThemeId } from "../../src/themes/lexicon";
import { localSignIn, signInDoor, stemField, watchPage, type DoorTheme } from "../support";

/**
 * Task 3.4 (Req 6.1, 8.1, 8.4): the skinned entry in the built SPA behind the real proxy (mock
 * upstream), in every theme at 1280 and 390 px: step 1, Next, answers with a keyboard-only tick,
 * extras, submit; the body the proxy receives is exactly what entry/toRequest.ts maps.
 */
const THEMES: [ThemeId, DoorTheme][] = [
  ["containment", "Containment Lab"],
  ["mad", "Mad Scientist"],
  ["pro", "Professional"],
];
const WIDTHS = [1280, 390] as const;
const byId = (page: Page, id: string) => page.locator(`[id="${id}"]`);

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** How many lines of text a button's label takes. */
const lines = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    // one rect per line box fragment; rects on the same line share (about) the same top
    const tops = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top));
    tops.sort((a, b) => a - b);
    return tops.filter((t, i) => i === 0 || t - tops[i - 1]! > 6).length;
  });

for (const [theme, door] of THEMES) {
  const L = LEXICON[theme];
  const markName = (letter: string) => fill(L.markCorrectLabel, { correct: L.correct, letter });

  for (const width of WIDTHS) {
    test(`${theme} at ${width} px: the full entry flow sends the mapped request`, async ({ page }) => {
      const w = watchPage(page);
      await page.setViewportSize({ width, height: width > 760 ? 900 : 844 });
      await page.goto("/");
      await localSignIn(page, `entry-${theme}-${width}@local.test`, signInDoor(door));
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      // the footer buttons carry exactly one arrow: the lexicon's (no CSS arrow added on top)
      const pseudo = (selector: string, which: "::before" | "::after") =>
        page.locator(selector).evaluate((el, p) => getComputedStyle(el, p).content, which);
      expect(await pseudo(".entry-footer .button-primary", "::after")).toBe("none");

      // step 1
      const steps = page.getByTestId("entry-steps");
      await expect(steps.locator('li[aria-current="step"]')).toContainText(
        fill(L.stepOf, { n: 1, total: 2 }),
      );
      if (theme === "containment" && width < 760) {
        await expect(steps.locator(".step-compact")).toBeVisible();
        await expect(steps.locator(".step-compact")).toContainText(L.stepQuestion);
      } else {
        await expect(steps.locator(".step-compact")).toHaveCount(theme === "containment" ? 1 : 0);
        await expect(steps.locator("ol")).toBeVisible();
      }
      await noHorizontalScroll(page);
      await stemField(page).fill("  Which AWS service stores objects durably?  ");
      await page.getByRole("button", { name: L.next }).click();

      // step 2: three written answers, the fourth removed, one added back
      await expect(steps.locator('li[aria-current="step"]')).toContainText(
        fill(L.stepOf, { n: 2, total: 2 }),
      );
      await expect(byId(page, "field-options.0.text")).toBeFocused();
      const answers = ["Amazon S3", "Amazon EBS", "Amazon EFS"];
      for (const [i, text] of answers.entries()) await byId(page, `field-options.${i}.text`).fill(text);
      await page.getByRole("button", { name: fill(L.removeAnswer, { letter: "D" }) }).click();
      await expect(page.getByTestId(/^option-\d+$/)).toHaveCount(3);
      await page.getByRole("button", { name: L.addAnswer }).click();
      await expect(byId(page, "field-options.3.text")).toBeFocused();
      await page.keyboard.type("Amazon RDS");

      // keyboard only: from answer A's text to its tick, Space ticks A, the arrows move the key
      await byId(page, "field-options.0.text").focus();
      await page.keyboard.press(theme === "pro" ? "Shift+Tab" : "Tab");
      await expect(page.getByRole("radio", { name: markName("A") })).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByRole("radio", { name: markName("A") })).toBeChecked();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowUp");
      await expect(page.getByRole("radio", { name: markName("B") })).toBeChecked();
      await expect(page.getByRole("radio", { name: markName("A") })).not.toBeChecked();
      await expect(page.getByTestId("option-1")).toHaveClass(/is-key/);

      // the explanation of A, opened from its letter with the keyboard
      const toggle = page.getByRole("button", { name: fill(L.explainToggle, { letter: "A" }) });
      await toggle.focus();
      await page.keyboard.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await byId(page, "field-options.0.explanation").fill("Object storage with 11 nines of durability.");

      // extras: objective and one note
      await page.locator("details.extras > summary").click();
      await byId(page, "field-objective").fill("Choose the right storage service");
      await page.getByRole("button", { name: L.addNote }).click();
      await expect(byId(page, "field-chunks.0.text")).toBeFocused();
      await page.keyboard.type("Amazon S3 is object storage.");
      await byId(page, "field-chunks.0.source").fill("S3 user guide");
      await noHorizontalScroll(page);

      // phones: the footer is fixed and covers nothing; the primary button takes at most 2 lines
      const footer = page.locator(".entry-footer");
      await expect(footer).toBeVisible();
      if (width < 760) {
        expect(await lines(page, ".entry-footer .button-primary")).toBeLessThanOrEqual(2);
        expect(await lines(page, ".entry-footer .button-back")).toBe(1);
        const fixed = await footer.evaluate((el) => getComputedStyle(el).position === "fixed");
        expect(fixed).toBe(theme !== "pro");
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const last = (await page.locator("#add-note").boundingBox())!;
        const bar = (await footer.boundingBox())!;
        expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
        // nothing is painted over the bar (the page footer text once was, and took the click)
        const onTop = await page.locator(".entry-footer .button-primary").evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
        expect(onTop).toBe(true);
        if (theme === "containment") expect(await lines(page, ".entry-footer .button-primary")).toBe(1);
      }
      await expect(page.locator(".entry-footer .button-back")).toHaveText(L.back);
      expect(await pseudo(".entry-footer .button-back", "::before")).toBe("none");
      expect(await pseudo(".entry-footer .button-primary", "::after")).toBe("none");

      const sent = page.waitForRequest((r) => r.url().endsWith("/api/inspections") && r.method() === "POST");
      const accepted = page.waitForResponse(
        (r) => r.url().endsWith("/api/inspections") && r.request().method() === "POST",
      );
      await page.getByRole("button", { name: L.submit }).click();
      const body = (await sent).postDataJSON();
      expect(body).toEqual({
        stem: "Which AWS service stores objects durably?",
        format: "SINGLE_ANSWER",
        options: [
          {
            id: "a",
            text: "Amazon S3",
            isCorrect: false,
            explanation: "Object storage with 11 nines of durability.",
          },
          { id: "b", text: "Amazon EBS", isCorrect: true },
          { id: "c", text: "Amazon EFS", isCorrect: false },
          { id: "d", text: "Amazon RDS", isCorrect: false },
        ],
        examContext: { objective: "Choose the right storage service" },
        referenceChunks: [
          { chunkId: "note-1", text: "Amazon S3 is object storage.", source: "S3 user guide" },
        ],
      });
      expect((await accepted).status()).toBe(202);
      await expect(page.getByTestId("inspection-id")).toHaveText(/mock/);
      expect(w.consoleErrors).toEqual([]);
      expect(w.failedRequests).toEqual([]);
    });
  }
}
