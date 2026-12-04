import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH, validateGate } from "../src/gate/validateGate";
import { GATE_TEXT as T } from "../src/themes/lexicon";

/** Req 1.3, 2.7: the Gate's own checks, before any auth call. */
const twelve = "a".repeat(MIN_PASSWORD_LENGTH);
const eleven = "a".repeat(MIN_PASSWORD_LENGTH - 1);

describe("validateGate: sign-in", () => {
  it("accepts an email and any non-empty password", () => {
    expect(validateGate("signIn", { email: "a@b.example", password: "x", confirm: "" })).toEqual({});
  });

  it("does not apply the 12-character rule to an existing password", () => {
    expect(validateGate("signIn", { email: "a@b.example", password: eleven, confirm: "" })).toEqual({});
  });

  it("ignores the confirm field", () => {
    expect(validateGate("signIn", { email: "a@b.example", password: "x", confirm: "other" })).toEqual({});
  });

  it("names a missing email and a missing password", () => {
    expect(validateGate("signIn", { email: "", password: "", confirm: "" })).toEqual({
      email: T.errEmailMissing,
      password: T.errPasswordMissing,
    });
  });

  it("treats a blank email as missing and trims before the shape check", () => {
    expect(validateGate("signIn", { email: "   ", password: "x", confirm: "" })).toEqual({
      email: T.errEmailMissing,
    });
    expect(validateGate("signIn", { email: "  a@b.example  ", password: "x", confirm: "" })).toEqual({});
  });

  it.each(["name", "name@", "@b.example", "a@b", "a b@c.example", "a@b .example"])(
    "rejects the email shape %j",
    (email) => {
      expect(validateGate("signIn", { email, password: "x", confirm: "" })).toEqual({
        email: T.errEmailShape,
      });
    },
  );
});

describe("validateGate: sign-up", () => {
  it("accepts a 12-character password confirmed exactly", () => {
    expect(validateGate("signUp", { email: "a@b.example", password: twelve, confirm: twelve })).toEqual({});
  });

  it("rejects an 11-character password", () => {
    expect(validateGate("signUp", { email: "a@b.example", password: eleven, confirm: eleven })).toEqual({
      password: T.errPasswordShort,
    });
  });

  it("names a missing password but not a mismatch when there is no password yet", () => {
    expect(validateGate("signUp", { email: "a@b.example", password: "", confirm: "" })).toEqual({
      password: T.errPasswordMissing,
    });
  });

  it("rejects a confirmation that differs, including an empty one", () => {
    expect(validateGate("signUp", { email: "a@b.example", password: twelve, confirm: twelve + "!" })).toEqual(
      {
        confirm: T.errConfirmMismatch,
      },
    );
    expect(validateGate("signUp", { email: "a@b.example", password: twelve, confirm: "" })).toEqual({
      confirm: T.errConfirmMismatch,
    });
  });

  it("reports every field at once", () => {
    expect(validateGate("signUp", { email: "nope", password: "short", confirm: "other" })).toEqual({
      email: T.errEmailShape,
      password: T.errPasswordShort,
      confirm: T.errConfirmMismatch,
    });
  });
});
