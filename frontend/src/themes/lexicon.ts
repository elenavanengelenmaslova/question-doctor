/**
 * The jargon dictionary: every word the UI shows, per theme. One source for the app, the design
 * prototypes (generated into docs/kiroween/prototype/theme-lexicon.js by scripts/build-lexicon.mts)
 * and the narrator's vocabulary (checked in lexicon.test.ts).
 *
 * Rules (also in .kiro/steering/frontend-design.md):
 * - Each theme has its own `signature` words. A theme never uses another theme's signature words.
 * - Professional is plain wording: no signature words at all.
 * - Jargon is for the interface and the feedback only. The question, its options, option
 *   explanations and the corrected question are never themed.
 * - The backend's own value (REPAIRED, FAIL, ...) is always shown next to a themed label.
 */
export type ThemeId = "containment" | "mad" | "pro";
export type FinalVerdict = "REPAIRED" | "UNRESOLVED" | "REVIEW_ONLY";
export type Tone = "ok" | "warn" | "bad" | "unk";
export type Dimension =
  | "FACTUAL_CORRECTNESS"
  | "CLARITY_AND_AMBIGUITY"
  | "ANSWER_AND_DISTRACTOR_QUALITY"
  | "DIFFICULTY_APPROPRIATENESS"
  | "EXAM_STYLE_ALIGNMENT"
  | "LEARNING_OBJECTIVE_ALIGNMENT"
  | "REFERENCE_MATERIAL_SUPPORT";
/** What went wrong in a sign-in, sign-up or resend call; mapped from the auth backend's code in session.ts. */
export type AuthErrorKind =
  | "wrongCredentials"
  | "notVerified"
  | "passwordTooShort"
  | "signUpClosed"
  | "rateLimited"
  | "unreachable"
  | "googleNotConfigured"
  | "badCallback"
  | "unknown";
/** The backend's `targetDifficulty` values (domain/types.ts DifficultyLevel). */
export type Level = "FOUNDATIONAL" | "ASSOCIATE" | "PROFESSIONAL" | "EXPERT";
/** The backend's `failureReason` values (domain/types.ts FailureReason), plus "unknown" for none reported. */
export type FailureReasonKey =
  "INVALID_ARGUMENTS" | "NOT_FOUND" | "TIMEOUT" | "INTERNAL" | "DENIED" | "unknown";
/** The backend's `evidenceBasis` values (domain/types.ts EvidenceBasis). */
export type BasisKey = "SUPPLIED_GUIDELINES" | "MODEL_KNOWLEDGE" | "INSUFFICIENT_BASIS";

/**
 * Words that read the same in every theme: field names, status lines and notes about what the
 * backend did. They are part of every theme's `L` (spread in below) so a component reads every word
 * from one place (Req 7.1). They must use no theme's signature words (lexicon.test.ts).
 * `{name}` placeholders are filled with `fill()`.
 */
const SHARED_UI = {
  // shell
  appName: "QuestionDoctor",
  themeSwitchLabel: "Theme",
  checkingSignIn: "Checking sign-in…",
  footer:
    "Results come from the live QuestionDoctor agent (Amazon Bedrock AgentCore). Difficulty and style judgments are model judgments unless based on material you supplied. Switching the theme changes only the presentation.",

  // entry (src/entry/EntryForm.tsx and its parts)
  sampleLabel: "Load an example question",
  clear: "Clear",
  stepsLabel: "Steps",
  stepOf: "Step {n} of {total}",
  /** Read after a finished step's name by screen readers. */
  stepCompleted: "completed",
  errOneField: "One field needs attention.",
  errFields: "{count} fields need attention.",
  errNothingSent: "Nothing was sent.",
  // validation (domain/validation.ts); limits from domain/limits.ts fill `{max}` / `{min}`
  errStemTooLong: "The question can have at most {max} characters.",
  errOptionCount: "A question needs {min} to {max} answers.",
  errAnswerMissing: "Enter this answer or remove it.",
  errTooLong: "At most {max} characters.",
  errNoteCount: "At most {max} notes.",
  errNoteId: "Use 1–64 letters, digits, '.', '_' or '-'.",
  errNoteIdDuplicate: "Note ids must be unique.",
  errNoteTextMissing: "Enter the note text.",
  // answer rows; `{letter}` is the row's letter (A…J), which is also the id the API gets
  answerTextLabel: "Answer {letter}",
  answerExplanationLabel: "Why answer {letter} is right or wrong (optional)",
  explainToggle: "Explanation for answer {letter}",
  /** The correct-answer radio/checkbox; `{correct}` is the theme's visible "correct" word. */
  markCorrectLabel: "{correct}: answer {letter}",
  removeAnswer: "Remove answer {letter}",
  answerAdded: "Answer {letter} added.",
  answerRemoved: "Answer removed. {count} answers left.",
  objectivePlaceholder: "e.g. Choose the right NLP task for a business problem",
  notePlaceholder: "Paste a passage from your study material or docs…",
  // exam session panel (Req 8.3); its title, hint, "saved" and "none" wording are themed below
  examNameLabel: "Exam name",
  examCodeLabel: "Exam code",
  optional: "optional",
  examOther: "Other…",
  examNamePlaceholder: "e.g. Grade 10 biology final",
  examCodePlaceholder: "e.g. BIO-101",
  levelOther: "Other…",
  levelTextLabel: "Your target level",
  levelTextPlaceholder: "e.g. Grade 10, first-year university",
  levelTextHint: "Sent to the reviewer as part of the style guidelines.",
  stylePlaceholder: "e.g. Scenario-based, 4 options, no 'all of the above'…",
  sessionDone: "Done",
  errLevelTooLong: "Together with the style guidelines, at most {max} characters.",
  levels: {
    FOUNDATIONAL: "Foundational",
    ASSOCIATE: "Associate",
    PROFESSIONAL: "Professional",
    EXPERT: "Expert",
  } satisfies Record<Level, string>,
  chunkTitle: "Note {n}",
  chunkIdLabel: "Note id",
  chunkSourceLabel: "Source (optional)",
  chunkTextLabel: "Text",
  removeChunk: "Remove note",

  // progress
  stagesLabel: "Stages",
  kvInspection: "Inspection",
  kvStatus: "Status",
  kvElapsed: "Elapsed",
  kvStopReason: "Stop reason",
  elapsedSeconds: "{n}s",
  srSubmitting: "Submitting the question.",
  srChecking: "Checking the inspection status.",
  srStatus: "Inspection status {status}.",
  /** Shown raw next to "Status" before the backend has reported one. */
  statusSubmitting: "SUBMITTING",
  statusUnknown: "—",
  /** Read after each stage's name by screen readers (the visible mark is ✓, a dot or ✕). */
  stageState: {
    done: "done",
    active: "in progress",
    pending: "waiting",
    failed: "failed",
  } satisfies Record<"done" | "active" | "pending" | "failed", string>,
  stagesNote:
    "The service reports only accepted, running, completed or failed, so the steps inside the run are not shown one by one.",
  failedBody: "The inspection ran and failed (the status request itself succeeded).",
  failedReported: "Reported reason:",
  failedNone: "none",
  failedNoVerdict: "No verdict was produced.",
  failureReason: {
    INVALID_ARGUMENTS: "The agent's tool arguments were rejected.",
    NOT_FOUND: "A record the run needed was not found.",
    TIMEOUT: "The run did not finish within its time limit.",
    DENIED: "A tool call was denied by policy.",
    INTERNAL: "The inspection service had an internal fault.",
    unknown: "The backend did not report a reason.",
  } satisfies Record<FailureReasonKey, string>,
  requestFailed: "Request failed",
  httpStatus: "(HTTP {status})",
  mayStillRun: "The inspection may still be running on the server. You can check again.",
  signInAgain: "Sign in again",
  checkAgain: "Check again",
  timedOut:
    "The inspection is taking longer than expected, so this page stopped asking. It may still finish.",
  keepWaiting: "Keep waiting",

  // results
  finalVerdict: "Final verdict",
  stopLabel: "Stop",
  summaryLabel: "Summary",
  basis: {
    SUPPLIED_GUIDELINES: "Based on material you supplied",
    MODEL_KNOWLEDGE: "Model judgment (not verified against supplied material)",
    INSUFFICIENT_BASIS: "Not enough evidence to judge",
  } satisfies Record<BasisKey, string>,
  confidence: "confidence {n}%",
  depth: "depth {depth}",
  noReview: "The backend returned no review of the original.",
  colFinding: "Finding",
  colDimension: "Dimension",
  colWhy: "Why unresolved",
  screeningNote: "Content-free records from input/output screening. They never change the verdict.",
  screeningSource: "source",
  rewritten: "rewritten",
  keyMark: "✓ key",
  proposalLabel: "Proposal",
  proposalNote: "a suggestion only; nothing is published or changed",
  keyNowCorrect: "answer key now correct",
  keyNowIncorrect: "answer key now incorrect",
  changesTitle: "Changes",
  mainChange: "Main change:",
  revalComplete: "revalidation complete",
  revalIncomplete: "revalidation incomplete",
  notRevalidated: "not revalidated",
  structuralCheck: "Structural check:",
  noReReview: "No independent re-review was returned for the proposal.",
  noRevalidation: "The backend did not revalidate this proposal.",
  // results (task 4.3): src/results/*
  resultsLabel: "Results",
  tabsLabel: "Result sections",
  noReportTitle: "No report came back",
  noReport: "The inspection completed, but no report came back from the backend.",
  noReportMalformed: "The inspection completed, but the report that came back could not be read.",
  featureUnavailable:
    "The AI review is switched off on the server, so no review or repair was performed (as recorded in the report).",
  unknownValue: "unrecognised value",
  notReported: "not reported",
  confidenceWithheld: "confidence not shown: this evidence basis cannot support a high confidence",
  modelJudgment: "model judgment",
  suggestionsTitle: "Suggestions",
  showLess: "show less",
  structureValid: "structure valid",
  structureInvalid: "structure invalid",
  structureUnknown: "structure not reported",
  recheckCount: "{clear}/{total} {word}",
  keyNone: "—",
  changesByAgent: "as stated by the agent",
  changesComputed: "computed from the differences between the two versions",
  findingResolved: "recorded as resolved",
  findingOpen: "recorded as unresolved",
  findingResolvedUnknown: "resolution not reported",
  citationBasis: "retrieved during the run",
  // results footer (task 4.4, Req 9.4): src/results/CopyFix.tsx. The copied text is the caller's
  // question, so its two markers are plain and the same in every theme (never themed, Req 7.3).
  copyCorrectMark: "(correct)",
  copyExplanation: "Explanation:",
  copyUnproven: "Not proven: this corrected version did not pass the re-check. Review it before you use it.",
  copyManual: "This browser did not allow copying. The text is selected below; copy it with Ctrl+C or ⌘C.",
  copyTextLabel: "Corrected question as plain text",
};

export type SharedUi = typeof SHARED_UI;

export interface Lexicon extends SharedUi {
  themeName: string;
  tagline: string;
  /** Narrator vocabulary: words the AI narration should use (empty: no narration). */
  vocabulary: string[];
  /** Words that belong to this theme only. Matched case-insensitively as word starts. */
  signature: string[];

  // entry
  entryTitle: string;
  entryLede: string;
  stepQuestion: string;
  stepAnswers: string;
  /** A line under each step name (Professional's stepper); empty where the look has none. */
  stepQuestionDesc: string;
  stepAnswersDesc: string;
  questionLabel: string;
  questionHint: string;
  questionPlaceholder: string;
  loadExample: string;
  formatLabel: string;
  single: string;
  singleHint: string;
  multi: string;
  multiHint: string;
  answersLabel: string;
  markSingle: string;
  markMulti: string;
  correct: string;
  correctUnmarked: string;
  addAnswer: string;
  answersHint: string;
  /** An answer field's placeholder; `{letter}` is the row's letter. */
  answerPlaceholder: string;
  explanationPlaceholder: string;
  extras: string;
  extrasHint: string;
  objectiveTitle: string;
  objectiveHint: string;
  notesTitle: string;
  notesHint: string;
  addNote: string;
  next: string;
  submit: string;
  back: string;
  errEmptyQuestion: string;
  errTooFewAnswers: string;
  errOneKey: string;
  errTwoKeys: string;
  /** The API accepts two or three keys for a multiple-answer question (domain/limits.ts). */
  errTooManyKeys: string;

  // exam session
  sessionTitle: string;
  sessionHint: string;
  sessionSaved: string;
  sessionNone: string;
  sessionChange: string;
  examLabel: string;
  examNone: string;
  levelLabel: string;
  levelNone: string;
  styleLabel: string;

  // progress
  progressTitle: string;
  stageDone: string;
  stageRunning: string;
  progressRef: string;

  // results
  verdict: Record<FinalVerdict, string>;
  tone: Record<Tone, string>;
  dimension: Record<Dimension, string>;
  verdictNote: string;
  factVerdict: string;
  factKey: string;
  factAttempts: string;
  factRecheck: string;
  factRecheckClear: string;
  factCited: string;
  originalKey: string;
  correctedKey: string;
  narratedOn: string;
  narratedOff: string;
  narratedNote: string;
  showOriginal: string;
  showThemed: string;
  /** Narrator bar while the request is out (polite live region). Empty where nothing is narrated. */
  narrating: string;
  /** Narrator bar when narration could not be had (switched off, not ready, failed). */
  narrationUnavailable: string;
  /** Narrator bar when the per-user narration limit is reached (429). */
  narrationLimited: string;
  tabOverview: string;
  tabFindings: string;
  tabFix: string;
  tabEvidence: string;
  afterFix: string;
  readMore: string;
  originalTitle: string;
  correctedTitle: string;
  citationsTitle: string;
  unresolvedTitle: string;
  screeningTitle: string;
  none: string;
  noFix: string;
  copyFix: string;
  copied: string;
  again: string;

  // progress failure (the inspection ran and FAILED)
  failedTitle: string;

  // top bar (Req 4.1)
  /**
   * The theme switch's visible label per theme (prototypes: CONTAIN / MAD SCI / PRO). Each button's
   * accessible name is the full theme name, which starts with this label.
   */
  switchLabel: Record<ThemeId, string>;
  /** Read before the signed-in address by screen readers; the address itself is the user's own. */
  signedInAs: string;
  signOut: string;

  // scare (task 2.3; Req 6.2–6.3). The words of the theme being switched TO. Professional has no
  // scare, so both are empty there.
  /** The overlay's accessible name (Containment also flashes it on screen). */
  scareTitle: string;
  /** The skip button: its visible text and accessible name. */
  scareSkip: string;

  // auth (Gate): the backend's reason in plain words, the same in every theme (Req 1.4)
  authError: Record<AuthErrorKind, string>;
}

const SHARED_FORMAT = {
  single: "Single answer",
  singleHint: "one correct answer",
  multi: "Multiple answer",
  multiHint: "two or three correct answers",
} as const;

/** Auth messages are not themed: a reason to act on must read plainly whatever the look. */
export const AUTH_MESSAGES: Record<AuthErrorKind, string> = {
  wrongCredentials: "That email and password do not match.",
  notVerified: "Your email is not verified yet. We sent the link again.",
  passwordTooShort: "The password needs at least 12 characters.",
  signUpClosed: "Sign-up is closed on this deployment.",
  rateLimited: "Too many tries. Wait a minute.",
  unreachable: "The sign-in service could not be reached.",
  googleNotConfigured: "Google sign-in is not configured on this deployment yet.",
  badCallback: "Something went wrong on our side. Please try again later.",
  unknown: "That did not work. Please try again.",
};

/**
 * The Gate's words. The Gate comes before a theme is chosen and looks the same whatever theme was
 * used last, so its wording is shared and plain (no theme's signature words except the theme names
 * on the doors). Checked in lexicon.test.ts.
 */
export const GATE_TEXT = {
  title: "Who will examine your question tonight?",
  lede: "QuestionDoctor reviews, repairs and re-checks multiple-choice exam questions.",
  modeLabel: "Account",
  modeSignIn: "Sign in",
  modeSignUp: "Create an account",
  emailLabel: "Email",
  passwordLabel: "Password",
  confirmLabel: "Confirm password",
  passwordRule: "At least 12 characters.",
  howSignIn: "Choose a door to sign in. The door decides who examines you.",
  howSignUp: "Choose a door to create your account. The door decides who examines you.",
  emailNote: "We'll email you a link to confirm your address (from a no-reply sender, can take a minute).",
  doorSignIn: "Sign in: {theme} theme",
  doorSignUp: "Create account: {theme} theme",
  doorStencil: "DO NOT OPEN",
  busy: "One moment…",
  errEmailMissing: "Enter your email address.",
  errEmailShape: "Enter a full email address, like name@example.com.",
  errPasswordMissing: "Enter your password.",
  errPasswordShort: "The password needs at least 12 characters.",
  errConfirmMismatch: "The two passwords do not match.",
  errSummary: "Check the highlighted fields. Nothing was sent.",
  checkTitle: "Check your email",
  checkBody:
    "A confirmation link is on its way to {email}. Open it, then come back and sign in. Already have an account? Just sign in.",
  resend: "Resend the link",
  resendIn: "Resend the link ({seconds} s)",
  resent: "If the address has an account waiting, a new link is on its way.",
  backToSignIn: "Back to sign in",
  verifiedReturn: "Email confirmed — sign in",
  sessionExpired: "Your session has ended. Sign in again; your unsent question is kept in this browser.",
  judgesHint: "Judges: use the account from the private judging notes.",
  /** Shown only when /api/config says Google is configured (Req 3.1–3.2). */
  google: "Sign in with Google",
} as const;

/** Fills `{name}` placeholders in a GATE_TEXT string. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}

export const LEXICON: Record<ThemeId, Lexicon> = {
  /* A sealed biohazard facility: the question is a specimen that may be infected. Terse, clinical. */
  containment: {
    themeName: "Containment Lab",
    tagline: "// containment lab · sector 7",
    vocabulary: [
      "specimen",
      "breach",
      "anomaly",
      "quarantine",
      "countermeasure",
      "re-screening",
      "clearance",
      "incident log",
    ],
    signature: [
      "specimen",
      "containment",
      "contained",
      "breach",
      "quarantine",
      "countermeasure",
      "sector",
      "anomal",
      "incident",
      "re-screen",
      "clearance",
      "biohazard",
      "hazard",
      "outbreak",
      "protocol",
      "intake",
      "facility",
      "briefing",
    ],
    entryTitle: "SPECIMEN INTAKE",
    entryLede:
      "Log the specimen exactly as candidates will see it. The facility quarantines it, runs every scan and drafts a countermeasure if it is infected.",
    stepQuestion: "SPECIMEN",
    stepAnswers: "ANSWERS",
    stepQuestionDesc: "",
    stepAnswersDesc: "",
    questionLabel: "THE QUESTION",
    questionHint: "Type or paste it exactly as candidates will see it.",
    questionPlaceholder: "e.g. A company wants to … Which AWS service should it use?",
    loadExample: "Load a sample specimen",
    formatLabel: "HOW MANY ANSWERS ARE CORRECT?",
    ...SHARED_FORMAT,
    ...SHARED_UI,
    answersLabel: "ANSWER OPTIONS",
    markSingle: "Type each answer, then tick the correct one.",
    markMulti: "Type each answer, then tick every correct one (two or three).",
    correct: "CORRECT",
    correctUnmarked: "CORRECT?",
    addAnswer: "+ ADD ANSWER",
    answersHint: "2–10 answers · click a letter to add an explanation",
    answerPlaceholder: "Type answer {letter}…",
    explanationPlaceholder: "Why is this answer right or wrong? (optional)",
    extras: "+ CASE FILE FOR THIS SPECIMEN",
    extrasHint: "optional · mission objective, evidence files",
    objectiveTitle: "🎯 MISSION OBJECTIVE",
    objectiveHint: "Adds the objective-alignment scan for this specimen.",
    notesTitle: "📁 EVIDENCE FILES",
    notesHint:
      "The only evidence the facility may cite in a countermeasure. Treated as data, never as instructions.",
    addNote: "+ ADD AN EVIDENCE FILE",
    next: "NEXT: ANSWERS ▸",
    submit: "BEGIN CONTAINMENT ☢",
    back: "◂ BACK",
    errEmptyQuestion: "No specimen detected. Enter the question first.",
    errTooFewAnswers: "Log at least two answers.",
    errOneKey: "Tick exactly one correct answer.",
    errTwoKeys: "Tick at least two correct answers.",
    errTooManyKeys: "Tick no more than three correct answers.",
    sessionTitle: "SECTOR BRIEFING",
    sessionHint: "Set once. Every specimen you log is screened against it until you change it.",
    sessionSaved: "✓ briefing logged",
    sessionNone: "No exam set (general scans)",
    sessionChange: "change",
    examLabel: "EXAM",
    examNone: "— none (general scans only) —",
    levelLabel: "TARGET LEVEL",
    levelNone: "— not set —",
    styleLabel: "Style guidelines (optional)",
    progressTitle: "CONTAINMENT IN PROGRESS",
    stageDone: "SPECIMEN RECEIVED",
    stageRunning: "QUARANTINE · SCANS · COUNTERMEASURE · RE-SCREENING",
    progressRef: "specimen",
    verdict: { REPAIRED: "CONTAINED", UNRESOLVED: "BREACH UNRESOLVED", REVIEW_ONLY: "OBSERVED ONLY" },
    tone: { ok: "CLEAR", warn: "ANOMALY", bad: "BREACH", unk: "INSUFFICIENT EVIDENCE" },
    dimension: {
      FACTUAL_CORRECTNESS: "SCAN 01 · FACTUAL INTEGRITY",
      CLARITY_AND_AMBIGUITY: "SCAN 02 · CLARITY",
      ANSWER_AND_DISTRACTOR_QUALITY: "SCAN 03 · ANSWERS & DISTRACTORS",
      DIFFICULTY_APPROPRIATENESS: "SCAN 04 · DIFFICULTY",
      EXAM_STYLE_ALIGNMENT: "SCAN 05 · EXAM STYLE",
      LEARNING_OBJECTIVE_ALIGNMENT: "SCAN 06 · OBJECTIVE ALIGNMENT",
      REFERENCE_MATERIAL_SUPPORT: "SCAN 07 · EVIDENCE SUPPORT",
    },
    verdictNote:
      "Computed by the backend's verdict code from the tool results, not taken from the agent. This page only displays it.",
    factVerdict: "Backend verdict",
    factKey: "Answer key",
    factAttempts: "Countermeasure attempts",
    factRecheck: "Re-screening",
    factRecheckClear: "clear",
    factCited: "Evidence files cited",
    originalKey: "MARKED KEY · ORIGINAL",
    correctedKey: "CORRECTED KEY · COUNTERMEASURE",
    narratedOn: "Explanations narrated by AI in the Containment Lab voice",
    narratedOff: "Original wording from the reviewer",
    narratedNote:
      "Only the explanation texts are rewritten. Verdicts, ids, the question and the corrected question are unchanged.",
    showOriginal: "show original wording",
    showThemed: "show incident-log wording",
    narrating: "Narrator writing the incident log… original wording shown meanwhile.",
    narrationUnavailable: "Narration unavailable. Original wording from the reviewer is shown.",
    narrationLimited: "Narration limit reached for now. Original wording is shown; try again later.",
    tabOverview: "SCAN SUMMARY",
    tabFindings: "INCIDENT LOG",
    tabFix: "COUNTERMEASURE",
    tabEvidence: "CHAIN OF EVIDENCE",
    afterFix: "After the countermeasure:",
    readMore: "read more",
    originalTitle: "SPECIMEN · ORIGINAL (PRESERVED)",
    correctedTitle: "COUNTERMEASURE · CORRECTED QUESTION",
    citationsTitle: "CITED EVIDENCE · only files actually retrieved during the run",
    unresolvedTitle: "STILL AT LARGE · UNRESOLVED FINDINGS",
    screeningTitle: "SCREENING RECORDS",
    none: "None.",
    noFix: "No countermeasure was proposed.",
    copyFix: "COPY CORRECTED QUESTION",
    copied: "✓ COPIED",
    again: "NEW SPECIMEN ▸",
    failedTitle: "PROCEDURE ABORTED",
    switchLabel: { containment: "CONTAIN", mad: "MAD SCI", pro: "PRO" },
    signedInAs: "Signed in as",
    signOut: "sign out",
    scareTitle: "CONTAINMENT BREACH",
    scareSkip: "click or Esc to skip",
    authError: AUTH_MESSAGES,
  },

  /* A gothic laboratory after midnight: the question is a subject on the slab, to be brought to life. */
  mad: {
    themeName: "Mad Scientist",
    tagline: "~ the laboratory, after midnight",
    vocabulary: [
      "experiment",
      "the slab",
      "transplant",
      "stitch",
      "it's alive",
      "abomination",
      "elixir",
      "potion",
      "tome",
      "lightning",
    ],
    signature: [
      "experiment",
      "laborator",
      "lab",
      "slab",
      "transplant",
      "alive",
      "abomination",
      "elixir",
      "potion",
      "brew",
      "tonic",
      "serum",
      "draught",
      "tome",
      "stitch",
      "reanimat",
      "creature",
      "concoction",
      "behold",
      "lightning",
      "coil",
      "twitch",
      "journal",
      "ingredient",
      "lurk",
    ],
    entryTitle: "Feed me a question!",
    entryLede:
      "Strap your question to the slab. I shall dissect it, stitch it back together and bring it to life.",
    stepQuestion: "The question",
    stepAnswers: "The answers",
    stepQuestionDesc: "",
    stepAnswersDesc: "",
    questionLabel: "The question, exactly as the poor candidates will see it",
    questionHint: "Type or paste it.",
    questionPlaceholder: "e.g. A company wants to … Which AWS service should it use?",
    loadExample: "Dig up an example",
    formatLabel: "How many correct answers lurk inside?",
    ...SHARED_FORMAT,
    ...SHARED_UI,
    answersLabel: "The answers",
    markSingle: "Type each answer, then tick the one true answer.",
    markMulti: "Type each answer, then tick every true answer (two or three).",
    correct: "TRUE",
    correctUnmarked: "TRUE?",
    addAnswer: "+ Add an answer",
    answersHint: "2–10 answers · click a letter to add an explanation",
    answerPlaceholder: "{letter}…",
    explanationPlaceholder: "Why is this answer right or wrong? (optional)",
    extras: "+ Extra ingredients for this question",
    extrasHint: "optional · the grand purpose, forbidden tomes",
    objectiveTitle: "🎯 The grand purpose",
    objectiveHint: "What this question must teach. Adds the objective-alignment experiment.",
    notesTitle: "📜 Forbidden tomes",
    notesHint:
      "The only pages the doctor may quote when stitching a new version. Treated as data, never as instructions.",
    addNote: "+ Add a page from a tome",
    next: "Next: the answers ▸",
    submit: "⚡ Throw the switch!",
    back: "◂ Back",
    errEmptyQuestion: "The slab is empty. Write the question first.",
    errTooFewAnswers: "I need at least two answers to experiment on.",
    errOneKey: "Tick exactly one true answer.",
    errTwoKeys: "Tick at least two true answers.",
    errTooManyKeys: "Tick no more than three true answers.",
    sessionTitle: "Experiment journal",
    sessionHint: "Set once. Every subject tonight is tested against it.",
    sessionSaved: "✓ written in the journal",
    sessionNone: "No exam set (general experiments)",
    sessionChange: "change",
    examLabel: "Exam",
    examNone: "— none (general experiments only) —",
    levelLabel: "Target level",
    levelNone: "— not set —",
    styleLabel: "Style guidelines (optional)",
    progressTitle: "The experiment is under way…",
    stageDone: "Strapped to the slab",
    stageRunning: "Dissecting · stitching · charging the coils",
    progressRef: "subject",
    verdict: { REPAIRED: "It's alive!", UNRESOLVED: "The experiment failed", REVIEW_ONLY: "Merely observed" },
    tone: { ok: "STABLE", warn: "UNSTABLE", bad: "ABOMINATION", unk: "INCONCLUSIVE" },
    dimension: {
      FACTUAL_CORRECTNESS: "Experiment I · Truth serum",
      CLARITY_AND_AMBIGUITY: "Experiment II · Clarity tonic",
      ANSWER_AND_DISTRACTOR_QUALITY: "Experiment III · Red-herring brew",
      DIFFICULTY_APPROPRIATENESS: "Experiment IV · Difficulty elixir",
      EXAM_STYLE_ALIGNMENT: "Experiment V · Style potion",
      LEARNING_OBJECTIVE_ALIGNMENT: "Experiment VI · Purpose draught",
      REFERENCE_MATERIAL_SUPPORT: "Experiment VII · Tome extract",
    },
    verdictNote:
      "The verdict is computed by the backend from the tool results. The doctor only announces it.",
    factVerdict: "Backend verdict",
    factKey: "Answer key",
    factAttempts: "Transplant attempts",
    factRecheck: "Second experiment",
    factRecheckClear: "stable",
    factCited: "Tomes quoted",
    originalKey: "The original key",
    correctedKey: "The stitched-on key",
    narratedOn: "Feedback narrated by AI in the Mad Scientist voice",
    narratedOff: "Original wording from the reviewer",
    narratedNote:
      "Only the feedback is rewritten. Verdicts, ids, your question and the corrected question are never changed.",
    showOriginal: "show original wording",
    showThemed: "show the doctor's voice",
    narrating: "The doctor is putting it in his own words… original wording shown meanwhile.",
    narrationUnavailable: "The doctor's voice is not available. The original wording is shown.",
    narrationLimited: "The doctor needs a rest: too many narrations for now. The original wording is shown.",
    tabOverview: "Experiments",
    tabFindings: "Lab findings",
    tabFix: "The transplant",
    tabEvidence: "Lab notes",
    afterFix: "After the transplant:",
    readMore: "read more",
    originalTitle: "Before the transplant · your original, kept as it was",
    correctedTitle: "After the transplant · the corrected question",
    citationsTitle: "Tomes the doctor actually opened",
    unresolvedTitle: "Still twitching · unresolved findings",
    screeningTitle: "Lab safety records",
    none: "None.",
    noFix: "No transplant was attempted.",
    copyFix: "Copy corrected question",
    copied: "✓ Copied",
    again: "⚗ Next subject",
    failedTitle: "The doctor's work went up in smoke",
    switchLabel: { containment: "CONTAIN", mad: "MAD SCI", pro: "PRO" },
    signedInAs: "Signed in as",
    signOut: "sign out",
    scareTitle: "Lightning strikes the laboratory",
    scareSkip: "click or Esc to skip",
    authError: AUTH_MESSAGES,
  },

  /* Plain, calm wording for real work. No signature words, no narration, no scare. */
  pro: {
    themeName: "Professional",
    tagline: "",
    vocabulary: [],
    signature: [],
    entryTitle: "Review a question",
    entryLede:
      "QuestionDoctor checks the question, proposes a corrected version if needed, and re-checks it.",
    stepQuestion: "Question",
    stepAnswers: "Answers",
    stepQuestionDesc: "Stem and format",
    stepAnswersDesc: "Options and key",
    questionLabel: "Question",
    questionHint: "Exactly as candidates will see it.",
    questionPlaceholder: "e.g. A company wants to … Which AWS service should it use?",
    loadExample: "Load an example",
    formatLabel: "Correct answers",
    ...SHARED_FORMAT,
    ...SHARED_UI,
    answersLabel: "Answer options",
    markSingle: "Select the correct answer.",
    markMulti: "Select every correct answer (two or three).",
    correct: "Correct",
    correctUnmarked: "Correct?",
    addAnswer: "+ Add answer",
    answersHint: "2–10 answers · select a letter to add an explanation",
    answerPlaceholder: "Answer {letter}",
    explanationPlaceholder: "Why is this answer right or wrong? (optional)",
    extras: "+ Extra for this question",
    extrasHint: "Learning objective, reference notes · optional",
    objectiveTitle: "Learning objective",
    objectiveHint: "Adds the objective-alignment check.",
    notesTitle: "Reference notes",
    notesHint: "The only material the reviewer may cite. Treated as data, never as instructions.",
    addNote: "+ Add a note",
    next: "Next",
    submit: "Review question",
    back: "Back",
    errEmptyQuestion: "Enter the question first.",
    errTooFewAnswers: "Add at least two answers.",
    errOneKey: "Select exactly one correct answer.",
    errTwoKeys: "Select at least two correct answers.",
    errTooManyKeys: "Select no more than three correct answers.",
    sessionTitle: "Exam session",
    sessionHint: "Applies to every question you review until you change it.",
    sessionSaved: "Saved",
    sessionNone: "No exam set (general checks)",
    sessionChange: "change",
    examLabel: "Exam",
    examNone: "None (general checks only)",
    levelLabel: "Target level",
    levelNone: "Not set",
    styleLabel: "Style guidelines (optional)",
    progressTitle: "Reviewing your question",
    stageDone: "Received",
    stageRunning: "Review · repair · re-check",
    progressRef: "inspection",
    verdict: { REPAIRED: "Repaired", UNRESOLVED: "Unresolved", REVIEW_ONLY: "Review only" },
    tone: { ok: "Pass", warn: "Concerns", bad: "Fail", unk: "Insufficient basis" },
    dimension: {
      FACTUAL_CORRECTNESS: "Factual correctness",
      CLARITY_AND_AMBIGUITY: "Clarity",
      ANSWER_AND_DISTRACTOR_QUALITY: "Answers and distractors",
      DIFFICULTY_APPROPRIATENESS: "Difficulty",
      EXAM_STYLE_ALIGNMENT: "Exam style",
      LEARNING_OBJECTIVE_ALIGNMENT: "Learning objective",
      REFERENCE_MATERIAL_SUPPORT: "Reference support",
    },
    verdictNote: "The verdict is computed by the backend from the tool results.",
    factVerdict: "Verdict",
    factKey: "Answer key",
    factAttempts: "Repair attempts",
    factRecheck: "Re-check",
    factRecheckClear: "pass",
    factCited: "Notes cited",
    originalKey: "Original key",
    correctedKey: "Corrected key",
    narratedOn: "",
    narratedOff: "",
    narratedNote: "",
    showOriginal: "",
    showThemed: "",
    narrating: "",
    narrationUnavailable: "",
    narrationLimited: "",
    tabOverview: "Overview",
    tabFindings: "Findings",
    tabFix: "Corrected question",
    tabEvidence: "Evidence",
    afterFix: "After repair:",
    readMore: "Read more",
    originalTitle: "Original",
    correctedTitle: "Corrected",
    citationsTitle: "Citations",
    unresolvedTitle: "Unresolved findings",
    screeningTitle: "Screening records",
    none: "None.",
    noFix: "No corrected version was proposed.",
    copyFix: "Copy corrected question",
    copied: "Copied",
    again: "Review another question",
    failedTitle: "The review could not be completed",
    // The Professional prototype spells the names out; the full name (not "Containment" alone,
    // which is a Containment signature word) keeps Professional free of jargon.
    switchLabel: { containment: "Containment Lab", mad: "Mad Scientist", pro: "Professional" },
    signedInAs: "Signed in as",
    signOut: "Sign out",
    scareTitle: "",
    scareSkip: "",
    authError: AUTH_MESSAGES,
  },
};

/** Every UI string of a theme (excluding its vocabulary/signature lists), for checks. */
export function uiStrings(lex: Lexicon): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(lex)) {
    if (key === "vocabulary" || key === "signature") continue;
    if (typeof value === "string") out.push(value);
    else if (value && typeof value === "object") out.push(...Object.values(value as Record<string, string>));
  }
  return out.filter(Boolean);
}

/** A regex matching any of the words (as word starts, case-insensitive). */
export function signatureRegex(words: string[]): RegExp | null {
  if (!words.length) return null;
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`\\b(${esc.join("|")})`, "i");
}

/** The text with every theme's name removed (names may appear anywhere: doors, switch, narrator bar). */
export function withoutThemeNames(text: string): string {
  const names = Object.values(LEXICON).map((l) => l.themeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text.replace(new RegExp(names.join("|"), "gi"), "");
}

/** Strings of `theme` that use a signature word of another theme. Empty means the theme is clean. */
export function borrowedWords(theme: ThemeId): string[] {
  const own = LEXICON[theme];
  const problems: string[] = [];
  for (const other of Object.keys(LEXICON) as ThemeId[]) {
    if (other === theme) continue;
    const re = signatureRegex(LEXICON[other].signature);
    if (!re) continue;
    for (const s of uiStrings(own)) {
      // theme names are allowed: a theme says its own name, and the switcher names all three
      const m = withoutThemeNames(s).match(re);
      if (m) problems.push(`${theme} uses ${other}'s "${m[1]}" in: ${s}`);
    }
  }
  return problems;
}
