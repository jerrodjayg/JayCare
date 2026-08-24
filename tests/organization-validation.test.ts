import assert from "node:assert/strict";
import test from "node:test";

import {
  validateField,
  validateOrganizationForm,
} from "../app/internal/organizations/new/validation.ts";

function validOrganizationFormData() {
  const formData = new FormData();
  formData.set("organizationName", "Synthetic Clinic");
  formData.set("organizationType", "clinic");
  formData.set("companyPhone", "+1 555 0100");
  formData.set("recipientEmail", "ADMIN@EXAMPLE.COM");
  formData.set("addressLine1", "1 Main Street");
  formData.set("city", "Boston");
  formData.set("state", "MA");
  formData.set("postalCode", "02108");
  formData.set("country", "US");
  return formData;
}

test("address line 2 is optional and normalizes to an empty string", () => {
  const result = validateOrganizationForm(validOrganizationFormData());

  assert.equal(result.fieldErrors, undefined);
  assert.equal(result.data?.addressLine2, "");
});

test("address line 2 is still length-limited when provided", () => {
  assert.equal(
    validateField("addressLine2", "x".repeat(251)),
    "Address line 2 is too long.",
  );
});

test("other organization address fields remain required", () => {
  const formData = validOrganizationFormData();
  formData.delete("addressLine1");
  const result = validateOrganizationForm(formData);

  assert.equal(result.data, undefined);
  assert.equal(result.fieldErrors?.addressLine1, "Address line 1 is required.");
});
