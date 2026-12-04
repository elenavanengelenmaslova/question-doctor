// @vitest-environment node
import { describe, expect, it } from "vitest";
import { explanationItems, narrate, systemPrompt, validItem, type Complete } from "./narrator.js";

const reply =
  (items: { id: string; text: string }[]): Complete =>
  async () =>
    JSON.stringify({ items });

describe("narrator", () => {
  it("prompts with the theme's own vocabulary and forbids the other theme's words", () => {
    const mad = systemPrompt("mad");
    expect(mad).toMatch(/experiment/);
    expect(mad).toMatch(/Never use words of the other theme \(Containment Lab\): .*specimen/);
    const contain = systemPrompt("containment");
    expect(contain).toMatch(/specimen/);
    expect(contain).toMatch(/Never use words of the other theme \(Mad Scientist\): .*experiment/);
  });

  it("rejects a Mad Scientist rewrite that borrows a Containment word", () => {
    const original = "The marked answer (c) is incorrect.";
    expect(validItem(original, "Behold! The specimen's answer (c) is wrong!", "mad")).toBe(false);
    expect(validItem(original, "Behold! The answer (c) is a failed experiment!", "mad")).toBe(true);
  });

  it("rejects a Containment rewrite that borrows a Mad Scientist word", () => {
    const original = "The marked answer (c) is incorrect.";
    expect(validItem(original, "Breach: answer (c) is incorrect. It's alive no more.", "containment")).toBe(
      false,
    );
    expect(validItem(original, "Breach identified: answer (c) is incorrect.", "containment")).toBe(true);
  });

  it("allows a borrowed word when the original already used it", () => {
    const original = "Option b mentions a lab environment.";
    expect(validItem(original, "Breach note: option b mentions a lab environment.", "containment")).toBe(
      true,
    );
  });

  it("keeps option letters, otherwise falls back", () => {
    expect(validItem("Answer (a) is right, (d) is wrong.", "Answer (a) is right!", "mad")).toBe(false);
  });

  it("falls back to the original wording per item when a rewrite is invalid", async () => {
    const items = [
      { id: "review.FACTUAL_CORRECTNESS", text: "The marked answer (c) is incorrect." },
      { id: "review.CLARITY_AND_AMBIGUITY", text: "The stem is clear." },
    ];
    const r = await narrate(
      "mad",
      items,
      reply([
        { id: "review.FACTUAL_CORRECTNESS", text: "The specimen (c) is a breach!" },
        { id: "review.CLARITY_AND_AMBIGUITY", text: "Behold, the stem is as clear as a moonlit night!" },
      ]),
    );
    expect(r.items["review.FACTUAL_CORRECTNESS"]).toBe(items[0]!.text);
    expect(r.fellBack).toEqual(["review.FACTUAL_CORRECTNESS"]);
    expect(r.items["review.CLARITY_AND_AMBIGUITY"]).toMatch(/moonlit/);
  });

  it("never sends the question, options or corrected question", () => {
    const ids = explanationItems({
      review: {
        assessments: [
          { dimension: "FACTUAL_CORRECTNESS", explanation: "x", suggestions: [{ message: "y" }] },
        ],
      },
      proposal: { citations: [{ chunkId: "n1", supports: "z" }] },
      changes: [{ what: "w", why: "v" }],
    }).map((i) => i.id);
    expect(ids).toEqual([
      "review.FACTUAL_CORRECTNESS",
      "review.FACTUAL_CORRECTNESS.s0",
      "change.0.what",
      "change.0.why",
      "citation.0",
    ]);
  });
});
