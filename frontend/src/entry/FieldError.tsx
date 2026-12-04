import type { FieldErrors } from "../domain/validation";

/** A field's error message under it; its id is what `invalidProps` points `aria-describedby` at. */
export function FieldError({ id, errors }: { id: string; errors: FieldErrors }) {
  const m = errors[id];
  return m ? (
    <p className="field-error" id={`${id}-error`}>
      {m}
    </p>
  ) : null;
}

/** `aria-invalid` and `aria-describedby` for a field whose error path is `id`, when it has one. */
export function invalidProps(errors: FieldErrors, id: string) {
  return errors[id] ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};
}
