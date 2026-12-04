import type { ReactNode } from "react";
import { LIMITS, type Draft, type DraftChunk, type FieldErrors } from "../domain/validation";
import { fill } from "../themes/lexicon";
import { useTheme } from "../themes/ThemeContext";
import { FieldError, invalidProps } from "./FieldError";

interface Props {
  draft: Draft;
  errors: FieldErrors;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onObjective: (objective: string) => void;
  onChunk: (index: number, patch: Partial<DraftChunk>) => void;
  onAddChunk: () => void;
  onRemoveChunk: (index: number) => void;
}

/** A lexicon title with a leading symbol ("🎯 MISSION OBJECTIVE"): the symbol is decorative. */
function Titled({ text }: { text: string }): ReactNode {
  const m = /^([^\p{L}\p{N}]+)\s(.*)$/u.exec(text);
  if (!m) return text;
  return (
    <>
      <span aria-hidden="true">{m[1]} </span>
      {m[2]}
    </>
  );
}

/**
 * "+ Extra for this question" (Req 8.1, prototypes): a collapsed block with the learning objective
 * and the reference notes, each on its own card. Notes are sent as `referenceChunks` with the
 * caller ids `note-1`… (useEntry), editable; text up to the API's limit (validated, not cut).
 * Open/closed is owned by EntryForm so a failed submit can open it on the field with the error.
 */
export function Extras({
  draft,
  errors,
  open,
  onOpenChange,
  onObjective,
  onChunk,
  onAddChunk,
  onRemoveChunk,
}: Props) {
  const { L } = useTheme();
  return (
    <details
      className="extras"
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        if (now !== open) onOpenChange(now);
      }}
    >
      <summary>
        <span className="extras-title">{L.extras}</span> <span className="extras-hint">{L.extrasHint}</span>
      </summary>
      <div className="extras-body">
        <div className="extra-card">
          <label htmlFor="field-objective" className="extra-title">
            <Titled text={L.objectiveTitle} />
          </label>
          <p className="extra-hint" id="objective-hint">
            {L.objectiveHint}
          </p>
          <input
            id="field-objective"
            type="text"
            placeholder={L.objectivePlaceholder}
            value={draft.objective}
            onChange={(e) => onObjective(e.target.value)}
            aria-describedby={errors.objective ? "objective-error objective-hint" : "objective-hint"}
            aria-invalid={errors.objective ? true : undefined}
          />
          <FieldError id="objective" errors={errors} />
        </div>

        <div className="extra-card" role="group" aria-labelledby="notes-title">
          <h3 className="extra-title" id="notes-title">
            <Titled text={L.notesTitle} /> <span className="extra-count">({draft.chunks.length})</span>
          </h3>
          <p className="extra-hint">{L.notesHint}</p>
          <FieldError id="chunks" errors={errors} />
          {draft.chunks.map((c, i) => (
            <fieldset className="note" key={i} data-testid={`note-${i}`}>
              <legend>{fill(L.chunkTitle, { n: i + 1 })}</legend>
              <div className="note-ids">
                <div>
                  <label htmlFor={`field-chunks.${i}.chunkId`}>{L.chunkIdLabel}</label>
                  <input
                    id={`field-chunks.${i}.chunkId`}
                    type="text"
                    value={c.chunkId}
                    onChange={(e) => onChunk(i, { chunkId: e.target.value })}
                    {...invalidProps(errors, `chunks.${i}.chunkId`)}
                  />
                  <FieldError id={`chunks.${i}.chunkId`} errors={errors} />
                </div>
                <div>
                  <label htmlFor={`field-chunks.${i}.source`}>{L.chunkSourceLabel}</label>
                  <input
                    id={`field-chunks.${i}.source`}
                    type="text"
                    value={c.source}
                    onChange={(e) => onChunk(i, { source: e.target.value })}
                    {...invalidProps(errors, `chunks.${i}.source`)}
                  />
                  <FieldError id={`chunks.${i}.source`} errors={errors} />
                </div>
              </div>
              <label htmlFor={`field-chunks.${i}.text`}>{L.chunkTextLabel}</label>
              <textarea
                id={`field-chunks.${i}.text`}
                rows={3}
                placeholder={L.notePlaceholder}
                value={c.text}
                onChange={(e) => onChunk(i, { text: e.target.value })}
                {...invalidProps(errors, `chunks.${i}.text`)}
              />
              <FieldError id={`chunks.${i}.text`} errors={errors} />
              {/* the name carries the note number (an sr-only " 1" lost its space in name computation) */}
              <button
                type="button"
                className="linkbtn note-remove"
                aria-label={`${L.removeChunk} ${i + 1}`}
                onClick={() => onRemoveChunk(i)}
              >
                {L.removeChunk}
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="linkbtn"
            id="add-note"
            disabled={draft.chunks.length >= LIMITS.chunksMax}
            onClick={onAddChunk}
          >
            {L.addNote}
          </button>
        </div>
      </div>
    </details>
  );
}
