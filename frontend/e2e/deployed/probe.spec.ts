import { test } from "@playwright/test";
import { deployedSignIn } from "../support";

/** Diagnostic only (run with --grep @probe): prints the raw proxy answer for an unknown id. */
test("@probe raw proxy answer for an unknown inspection id", async ({ page }) => {
  await page.goto("/");
  await deployedSignIn(page);
  console.log("PROBE health", await (await page.request.get("/api/health")).text());
  console.log("PROBE diag", await (await page.request.get("/api/diag")).text());
  const r = await page.request.get("/api/inspections/doesNotExist0000000000000000000x");
  const h = r.headers();
  console.log("PROBE status", r.status());
  console.log(
    "PROBE headers",
    JSON.stringify({
      ct: h["content-type"],
      server: h["server"],
      via: h["via"],
      xcache: h["x-cache"],
      err: h["x-amzn-errortype"],
    }),
  );
  console.log("PROBE body", (await r.text()).slice(0, 300));
});
