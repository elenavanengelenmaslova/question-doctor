import type { Draft } from "../domain/validation";

/**
 * Example questions for the form, taken from the repository's demo sets
 * (scripts/demo-inspections/01-wrong-answer-key.json, scripts/demo-questions/04-flawed-distractor-aif.json,
 * scripts/demo-inspections/02-clean.json). Only the inputs live here; every result shown in the
 * app comes from the backend.
 */
export interface Sample {
  id: string;
  label: string;
  draft: Draft;
}

/** Samples fill the question only; the exam session stays as the user set it (set once, Req 8.3). */
const base = {
  objective: "",
  chunks: [],
};

export const SAMPLES: Sample[] = [
  {
    id: "wrong-key",
    label: "Wrong answer key, with reference notes",
    draft: {
      ...base,
      stem: "A research team has thousands of free-form employee comments and wants to determine recurring subjects before deciding which categories to track. Which language-processing task should it apply first?",
      format: "SINGLE_ANSWER",
      options: [
        {
          id: "a",
          text: "Topic modeling to discover recurring themes across the comments.",
          isCorrect: false,
          explanation: "",
        },
        {
          id: "b",
          text: "Sentiment analysis to label each comment as positive, negative, or neutral.",
          isCorrect: false,
          explanation: "",
        },
        {
          id: "c",
          text: "Text classification into an already defined list of categories.",
          isCorrect: true,
          explanation: "",
        },
        {
          id: "d",
          text: "Named-entity recognition to extract people, organizations, and locations.",
          isCorrect: false,
          explanation: "",
        },
      ],
      chunks: [
        {
          chunkId: "nlp-tasks",
          text: "Topic modeling is an unsupervised technique that discovers recurring themes in a collection of unlabeled documents. Text classification assigns documents to a set of categories that must be defined in advance.",
          source: "demo study notes",
        },
      ],
    },
  },
  {
    id: "overlap",
    label: "Distractor that overlaps the answer",
    draft: {
      ...base,
      stem: "A research team has thousands of free-form employee comments and wants to determine recurring subjects before deciding which categories to track. Which language-processing task should it apply first?",
      format: "SINGLE_ANSWER",
      options: [
        {
          id: "a",
          text: "Topic identification.",
          isCorrect: true,
          explanation: "Identifying topics reveals recurring subjects discussed in text.",
        },
        {
          id: "b",
          text: "Grouping the comments to surface the recurring themes they contain.",
          isCorrect: false,
          explanation: "",
        },
        {
          id: "c",
          text: "Machine translation into a second language.",
          isCorrect: false,
          explanation: "Translation changes the language of text without determining its recurring themes.",
        },
        {
          id: "d",
          text: "Text summarization of each individual comment.",
          isCorrect: false,
          explanation:
            "Summarization shortens individual texts rather than directly identifying a set of recurring subjects.",
        },
      ],
    },
  },
];
