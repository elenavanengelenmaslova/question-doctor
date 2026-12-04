import type { ThemeId } from "../themes/lexicon";

/** Original line-art marks per theme (no third-party artwork). Decorative: hidden from assistive tech. */
export function BrandMark({ theme }: { theme: ThemeId }) {
  const common = {
    className: "brand-mark",
    viewBox: "0 0 40 40",
    "aria-hidden": true,
    focusable: false,
  } as const;
  if (theme === "containment") {
    return (
      <svg {...common}>
        <circle cx="20" cy="20" r="17" fill="none" stroke="var(--accent-2)" strokeWidth="2.5" />
        <circle cx="20" cy="20" r="4" fill="var(--accent)" />
        {[0, 120, 240].map((a) => (
          <path
            key={a}
            d="M20 15 L14 6 A16 16 0 0 1 26 6 Z"
            fill="var(--accent)"
            transform={`rotate(${a} 20 20)`}
            opacity="0.9"
          />
        ))}
      </svg>
    );
  }
  if (theme === "mad") {
    return (
      <svg {...common}>
        <path
          d="M15 4 h10 M17 4 v10 L7 33 a3 3 0 0 0 3 4 h20 a3 3 0 0 0 3-4 L23 14 V4"
          fill="none"
          stroke="var(--accent-2)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path d="M10.5 27 h19 l2.5 6 a2 2 0 0 1-2 3 h-20 a2 2 0 0 1-2-3 z" fill="var(--accent)" />
        <circle cx="17" cy="22" r="1.8" fill="var(--accent)" />
        <circle cx="22" cy="18" r="1.2" fill="var(--accent)" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 15 L20 7 L36 15 L20 23 Z" fill="var(--accent-2)" />
      <path
        d="M10 18 v8 c0 3 5 6 10 6 s10-3 10-6 v-8"
        fill="none"
        stroke="var(--accent-2)"
        strokeWidth="2.5"
      />
      <path d="M34 16 v10" stroke="var(--accent-2)" strokeWidth="2" />
      <circle cx="34" cy="28" r="2" fill="var(--accent-2)" />
    </svg>
  );
}
