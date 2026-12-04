import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  if (typeof window === "undefined") return; // node-environment tests (server/)
  cleanup();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  document.cookie = "qd-test-user=; path=/; max-age=0";
});
