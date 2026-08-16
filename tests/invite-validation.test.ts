import assert from "node:assert/strict";
import test from "node:test";

import {
  hashInviteToken,
  isValidRawInviteToken,
} from "../app/invite/[token]/token.ts";
import {
  readInviteFormValues,
  validateInviteValues,
} from "../app/invite/[token]/validation.ts";

const validValues = {
  firstName: "Ada",
  lastName: "Lovelace",
  phoneNumber: "+44 20 7946 0958",
  password: "Securepass1",
  confirmPassword: "Securepass1",
};

test("raw invite tokens require the exact server-generated base64url shape", () => {
  assert.equal(isValidRawInviteToken("a".repeat(43)), true);
  assert.equal(isValidRawInviteToken("a".repeat(42)), false);
  assert.equal(isValidRawInviteToken(`${"a".repeat(42)}=`), false);
  assert.equal(isValidRawInviteToken(`${"a".repeat(42)}!`), false);
});

test("raw invite tokens are SHA-256 hashed before database lookup", () => {
  const rawToken = "a".repeat(43);
  const digest = hashInviteToken(rawToken);

  assert.equal(
    digest,
    "66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0",
  );
  assert.notEqual(digest, rawToken);
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test("all invite form fields are required", () => {
  const result = validateInviteValues({
    firstName: "",
    lastName: "",
    phoneNumber: "",
    password: "",
    confirmPassword: "",
  });

  assert.equal(result.data, undefined);
  assert.deepEqual(Object.keys(result.fieldErrors).sort(), [
    "confirmPassword",
    "firstName",
    "lastName",
    "password",
    "phoneNumber",
  ]);
});

test("password requires at least eight characters", () => {
  const result = validateInviteValues({
    ...validValues,
    password: "Short1",
    confirmPassword: "Short1",
  });

  assert.equal(result.data, undefined);
  assert.equal(
    result.fieldErrors.password,
    "Password does not meet the requirements.",
  );
});

test("password requires a number", () => {
  const result = validateInviteValues({
    ...validValues,
    password: "Securepass",
    confirmPassword: "Securepass",
  });

  assert.equal(result.data, undefined);
  assert.equal(
    result.fieldErrors.password,
    "Password does not meet the requirements.",
  );
});

test("password requires an uppercase letter", () => {
  const result = validateInviteValues({
    ...validValues,
    password: "securepass1",
    confirmPassword: "securepass1",
  });

  assert.equal(result.data, undefined);
  assert.equal(
    result.fieldErrors.password,
    "Password does not meet the requirements.",
  );
});

test("password and confirmation must match", () => {
  const result = validateInviteValues({
    ...validValues,
    confirmPassword: "Different1",
  });

  assert.equal(result.data, undefined);
  assert.equal(result.fieldErrors.confirmPassword, "Passwords do not match.");
});

test("valid names and international phone text are trimmed", () => {
  const result = validateInviteValues({
    ...validValues,
    firstName: "  Ada  ",
    lastName: "  Lovelace  ",
    phoneNumber: "  +44 (0)20 7946 0958 ext. 4  ",
  });

  assert.deepEqual(result.data, {
    firstName: "Ada",
    lastName: "Lovelace",
    phoneNumber: "+44 (0)20 7946 0958 ext. 4",
    password: "Securepass1",
  });
});

test("browser-supplied email and organization fields are ignored", () => {
  const formData = new FormData();
  Object.entries(validValues).forEach(([name, value]) => {
    formData.set(name, value);
  });
  formData.set("email", "attacker@example.com");
  formData.set("organizationId", "attacker-controlled-id");

  assert.deepEqual(readInviteFormValues(formData), validValues);
});
