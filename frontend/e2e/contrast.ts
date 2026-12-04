import type { Page } from "@playwright/test";

/** One measured text: where it is, how large, and its worst-case contrast against its backdrop. */
export interface ContrastRow {
  text: string;
  selector: string;
  px: number;
  weight: number;
  ratio: number;
  need: number;
}

/**
 * WCAG AA text contrast (1.4.3) of every visible text under `selector`, measured on the computed
 * styles in the browser. A text colour is checked against every colour its backdrop can show:
 * solid and semi-transparent backgrounds are composited; for a gradient, every stop is tried and the
 * worst one counts. Thresholds: 4.5:1, or 3:1 for large text (>= 24 px, or >= 18.66 px bold).
 * Field values (input, textarea, select) count as text. Screen-reader-only text (a 1 px box) is
 * not painted and is skipped. Full WCAG validation still needs manual testing with assistive
 * technologies.
 */
export function measureContrast(page: Page, selector: string): Promise<ContrastRow[]> {
  return page.evaluate((sel) => {
    type RGBA = [number, number, number, number];
    const parse = (c: string): RGBA[] =>
      Array.from(c.matchAll(/rgba?\(([^)]+)\)/g), (m) => {
        const p = m[1]!
          .split(/[ ,/]+/)
          .filter(Boolean)
          .map(Number);
        return [p[0]!, p[1]!, p[2]!, p[3] ?? 1] as RGBA;
      });
    const over = (top: RGBA, under: RGBA): RGBA => {
      const a = top[3];
      return [0, 1, 2].map((i) => top[i]! * a + under[i]! * (1 - a)).concat(1) as RGBA;
    };
    const lum = (c: RGBA) => {
      const ch = c.slice(0, 3).map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
    };
    const ratio = (a: RGBA, b: RGBA) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x! + 0.05) / (y! + 0.05);
    };
    /** Every opaque colour the backdrop of `el` can show (worst case over gradient stops). */
    const backdrops = (el: Element | null): RGBA[] => {
      if (!el) return [[255, 255, 255, 1]];
      const s = getComputedStyle(el);
      let layers = backdrops(el.parentElement);
      // The background colour sits under the background image (a gradient).
      const bg = parse(s.backgroundColor)[0];
      if (bg && bg[3] > 0) layers = layers.map((u) => over(bg, u));
      const image = s.backgroundImage.startsWith("url(") ? "none" : s.backgroundImage;
      const stops = image === "none" ? [] : parse(image);
      if (stops.length) layers = stops.flatMap((g) => layers.map((u) => over(g, u)));
      // Keep the set small: identical colours count once.
      return [...new Map(layers.map((c) => [c.map((v) => Math.round(v)).join(","), c])).values()];
    };
    const fieldText = (el: Element): string => {
      if (el instanceof HTMLInputElement)
        return el.type === "radio" || el.type === "checkbox" ? "" : el.value;
      if (el instanceof HTMLTextAreaElement) return el.value;
      if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.text ?? "";
      return "";
    };
    const out: {
      text: string;
      selector: string;
      px: number;
      weight: number;
      ratio: number;
      need: number;
    }[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      if (el instanceof HTMLOptionElement) continue; // shown through its <select>
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim());
      const field = fieldText(el).trim();
      if (!own && !field) continue;
      const rect = el.getBoundingClientRect();
      if (!el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue;
      if (rect.width <= 1 || rect.height <= 1) continue; // screen-reader-only text
      const s = getComputedStyle(el);
      const fg = parse(s.color)[0]!;
      const opacity = (() => {
        let o = 1;
        for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
        return o;
      })();
      const px = parseFloat(s.fontSize);
      const weight = Number(s.fontWeight);
      const need = px >= 24 || (px >= 18.66 && weight >= 700) ? 3 : 4.5;
      const worst = Math.min(
        ...backdrops(el).map((b) => ratio(over([fg[0], fg[1], fg[2], fg[3] * opacity], b), b)),
      );
      out.push({
        text: (field || el.textContent!.trim()).slice(0, 48),
        selector: `${el.tagName.toLowerCase()}.${Array.from(el.classList).join(".")}`,
        px,
        weight,
        ratio: Math.round(worst * 100) / 100,
        need,
      });
    }
    return out;
  }, selector);
}
