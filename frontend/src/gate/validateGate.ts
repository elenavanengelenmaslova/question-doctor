import { GATE_TEXT } from "../themes/lexicon";

export type GateMode = "signIn" | "signUp";
export type GateField = "email" | "password" | "confirm";
export type GateErrors = Partial<Record<GateField, string>>;

/** The backend rule (amplify.jsonc `minPasswordLength`). */
export const MIN_PASSWORD_LENGTH = 12;

/** A plain shape check (something@something.tld, no spaces); the backend has the final say. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Field errors for one submit, checked before any auth call (Req 1.3, 2.7). Empty means valid.
 * Sign-in checks only that the password is present: the length rule applies to new passwords.
 */
export function validateGate(
  mode: GateMode,
  values: { email: string; password: string; confirm: string },
): GateErrors {
  const errors: GateErrors = {};
  const email = values.email.trim();
  if (!email) errors.email = GATE_TEXT.errEmailMissing;
  else if (!EMAIL_SHAPE.test(email)) errors.email = GATE_TEXT.errEmailShape;

  if (!values.password) errors.password = GATE_TEXT.errPasswordMissing;
  else if (mode === "signUp" && values.password.length < MIN_PASSWORD_LENGTH)
    errors.password = GATE_TEXT.errPasswordShort;

  if (mode === "signUp" && values.password && values.confirm !== values.password)
    errors.confirm = GATE_TEXT.errConfirmMismatch;
  return errors;
}
