export const organizationTypes = [
  "hospital",
  "clinic",
  "urgent_care",
  "private_practice",
  "other",
] as const;

export type OrganizationType = (typeof organizationTypes)[number];

export const fieldNames = [
  "organizationName",
  "organizationType",
  "companyPhone",
  "recipientEmail",
  "addressLine1",
  "addressLine2",
  "city",
  "state",
  "postalCode",
  "country",
] as const;

export type OrganizationFieldName = (typeof fieldNames)[number];
export type FieldErrors = Partial<Record<OrganizationFieldName, string>>;

export type OrganizationInput = {
  organizationName: string;
  organizationType: OrganizationType;
  companyPhone: string;
  recipientEmail: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

const fieldLabels: Record<OrganizationFieldName, string> = {
  organizationName: "Organization name",
  organizationType: "Organization type",
  companyPhone: "Company phone",
  recipientEmail: "Recipient email",
  addressLine1: "Address line 1",
  addressLine2: "Address line 2",
  city: "City",
  state: "State",
  postalCode: "ZIP or postal code",
  country: "Country",
};

const maximumLengths: Record<OrganizationFieldName, number> = {
  organizationName: 200,
  organizationType: 32,
  companyPhone: 50,
  recipientEmail: 320,
  addressLine1: 250,
  addressLine2: 250,
  city: 120,
  state: 120,
  postalCode: 32,
  country: 120,
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateField(
  name: OrganizationFieldName,
  rawValue: string,
): string | undefined {
  const value = rawValue.trim();

  if (!value) {
    if (name === "addressLine2") return undefined;
    return `${fieldLabels[name]} is required.`;
  }

  if (value.length > maximumLengths[name]) {
    return `${fieldLabels[name]} is too long.`;
  }

  if (
    name === "organizationType" &&
    !organizationTypes.includes(value as OrganizationType)
  ) {
    return "Select a valid organization type.";
  }

  if (name === "recipientEmail" && !emailPattern.test(value)) {
    return "Enter a valid email address.";
  }

  return undefined;
}

export function validateOrganizationForm(formData: FormData):
  | { data: OrganizationInput; fieldErrors: undefined }
  | { data: undefined; fieldErrors: FieldErrors } {
  const rawValues = Object.fromEntries(
    fieldNames.map((name) => [name, String(formData.get(name) ?? "")]),
  ) as Record<OrganizationFieldName, string>;
  const fieldErrors: FieldErrors = {};

  for (const name of fieldNames) {
    const error = validateField(name, rawValues[name]);
    if (error) fieldErrors[name] = error;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { data: undefined, fieldErrors };
  }

  return {
    data: {
      organizationName: rawValues.organizationName.trim(),
      organizationType: rawValues.organizationType.trim() as OrganizationType,
      companyPhone: rawValues.companyPhone.trim(),
      recipientEmail: rawValues.recipientEmail.trim().toLowerCase(),
      addressLine1: rawValues.addressLine1.trim(),
      addressLine2: rawValues.addressLine2.trim(),
      city: rawValues.city.trim(),
      state: rawValues.state.trim(),
      postalCode: rawValues.postalCode.trim(),
      country: rawValues.country.trim(),
    },
    fieldErrors: undefined,
  };
}
