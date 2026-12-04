import { defineConfig, devices } from "@playwright/test";

/**
 * Projects:
 *  integration  real proxy + built SPA + mock upstream (contract fixtures). No AWS, no cost.
 *  integration-webkit  the Gate, scares and entry specs of `integration` in WebKit (opt-in).
 *  deployed     the Amplify preview URL + the real backend. Needs QD_BASE_URL, QD_DEMO_EMAIL, QD_DEMO_PASSWORD.
 *  demo         per-feature recordings against the local mock stack (videos into artifacts/demos/).
 *  demo-live    the final walkthrough against the deployed app (video into artifacts/demos/).
 * Configuration comes from the environment only; nothing account- or user-specific is committed.
 */
const LOCAL_PORT = 4180;
const MOCK_PORT = 8790;
const localUrl = `http://127.0.0.1:${LOCAL_PORT}`;
const deployedUrl = process.env.QD_BASE_URL;
const projectArg = process.argv.find((a) => a.startsWith("--project="))?.split("=")[1];
const needsLocal =
  !projectArg || projectArg === "integration" || projectArg === "integration-webkit" || projectArg === "demo";

const video1080 = { mode: "on" as const, size: { width: 1920, height: 1080 } };

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
    ["json", { outputFile: "test-results/report.json" }],
  ],
  use: {
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    // reducedMotion "reduce": no theme scare (Req 6.3), so a door sign-in opens the exam screen at
    // once as the suites expect. The scare suite (integration/scares.spec.ts) opts back in.
    {
      name: "integration",
      testMatch: /integration\/.*\.spec\.ts/,
      use: { baseURL: localUrl, reducedMotion: "reduce" },
    },
    {
      // The same local stack in WebKit (the design checks the prototypes in Chromium + WebKit):
      // the Gate, the scares and the entry. Opt-in only (`--project=integration-webkit`), so the
      // default `test:e2e` run stays Chromium. Needs `npx playwright install webkit` once.
      name: "integration-webkit",
      testMatch: /integration\/(gate|scares|entry)\.spec\.ts/,
      use: { ...devices["Desktop Safari"], baseURL: localUrl, reducedMotion: "reduce" },
    },
    {
      // Real credentials are typed here: no traces (they hold DOM snapshots incl. input values).
      // Screenshots/videos only show the masked password field. Failure page snapshots
      // (error-context.md) are sanitised by the sign-in form, which clears a rejected password.
      name: "deployed",
      testMatch: /deployed\/.*\.spec\.ts/,
      timeout: 8 * 60 * 1000,
      use: { baseURL: deployedUrl, trace: "off", reducedMotion: "reduce" },
    },
    {
      name: "demo",
      testMatch: /demo\/features\.spec\.ts/,
      timeout: 3 * 60 * 1000,
      use: {
        baseURL: localUrl,
        viewport: { width: 1920, height: 1080 },
        video: video1080,
        launchOptions: { slowMo: 120 },
      },
    },
    {
      // Kiroween demo: the local build (localhost:5174, real API and narrator). Paid; run on approval only.
      name: "demo-kiroween",
      testMatch: /demo\/kiroween\.spec\.ts/,
      use: { baseURL: "http://localhost:5174", viewport: { width: 1920, height: 1080 }, video: video1080, trace: "off", screenshot: "off" },
    },
    {
      name: "demo-live",
      testMatch: /demo\/walkthrough\.spec\.ts/,
      timeout: 10 * 60 * 1000,
      use: { baseURL: deployedUrl, viewport: { width: 1920, height: 1080 }, video: video1080, trace: "off" },
    },
  ],
  webServer: needsLocal
    ? [
        {
          command: `npx tsx e2e/mock-upstream/server.ts`,
          url: `http://127.0.0.1:${MOCK_PORT}/health`,
          env: { MOCK_PORT: String(MOCK_PORT) },
          reuseExistingServer: false,
          stdout: "ignore",
        },
        {
          command: `npx tsx server/local.ts`,
          url: `${localUrl}/api/health`,
          env: {
            PORT: String(LOCAL_PORT),
            STATIC_DIR: "dist",
            QD_LOCAL_TEST_AUTH: "1",
            QD_API_BASE_URL: `http://127.0.0.1:${MOCK_PORT}`,
            QD_STARTS_PER_USER_PER_HOUR: "100",
            QD_READS_PER_USER_PER_MINUTE: "600",
            // Public feature flags (GET /api/config), pinned to their defaults so a developer's
            // shell cannot change what the integration suite sees.
            QD_SIGNUP_ENABLED: "true",
            QD_GOOGLE_ENABLED: "false",
            // Off: the local stack has no model (a loopback upstream gets no narrator, so /api/narrate
            // can only answer 503). The narrator suite (integration/narration.spec.ts) turns the
            // browser's flag on with page.route and stubs /api/narrate itself.
            QD_NARRATOR_ENABLED: "false",
          },
          reuseExistingServer: false,
          stdout: "ignore",
        },
      ]
    : undefined,
});
