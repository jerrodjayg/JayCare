export const inviteFieldNames = [
  "firstName",
  "lastName",
  "phoneNumber",
  "password",
  "confirmPassword",
] as const;

export type InviteFieldName = (typeof inviteFieldNames)[number];
export type InviteFieldErrors = Partial<Record<InviteFieldName, string>>;

export type InviteFormValues = Record<InviteFieldName, string>;

export type ValidInviteForm = {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  password: string;
};

export const inviteFieldMaximums = {
  firstName: 100,
  lastName: 100,
  phoneNumber: 50,
  password: 128,
  confirmPassword: 128,
} as const;

export function getPasswordRequirements(password: string) {
  return {
    minimumLength: password.length >= 8,
    hasNumber: /[0-9]/.test(password),
    hasUppercase: /[A-Z]/.test(password),
  };
}

export function validateInviteValues(values: InviteFormValues):
  | { data: ValidInviteForm; fieldErrors: undefined }
  | { data: undefined; fieldErrors: InviteFieldErrors } {
  const firstName = values.firstName.trim();
  const lastName = values.lastName.trim();
  const phoneNumber = values.phoneNumber.trim();
  const { password, confirmPassword } = values;
  const fieldErrors: InviteFieldErrors = {};

  if (!firstName) fieldErrors.firstName = "First name is required.";
  if (!lastName) fieldErrors.lastName = "Last name is required.";
  if (!phoneNumber) fieldErrors.phoneNumber = "Phone number is required.";
  if (!password) fieldErrors.password = "Password is required.";
  if (!confirmPassword) {
    fieldErrors.confirmPassword = "Confirm your password.";
  }

  if (firstName.length > inviteFieldMaximums.firstName) {
    fieldErrors.firstName = "First name is too long.";
  }
  if (lastName.length > inviteFieldMaximums.lastName) {
    fieldErrors.lastName = "Last name is too long.";
  }
  if (phoneNumber.length > inviteFieldMaximums.phoneNumber) {
    fieldErrors.phoneNumber = "Phone number is too long.";
  }
  if (password.length > inviteFieldMaximums.password) {
    fieldErrors.password = "Password is too long.";
  }

  const requirements = getPasswordRequirements(password);
  if (
    password &&
    (!requirements.minimumLength ||
      !requirements.hasNumber ||
      !requirements.hasUppercase)
  ) {
    fieldErrors.password = "Password does not meet the requirements.";
  }

  if (password && confirmPassword && password !== confirmPassword) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { data: undefined, fieldErrors };
  }

  return {
    data: { firstName, lastName, phoneNumber, password },
    fieldErrors: undefined,
  };
}

export function readInviteFormValues(formData: FormData): InviteFormValues {
  return Object.fromEntries(
    inviteFieldNames.map((name) => [name, String(formData.get(name) ?? "")]),
  ) as InviteFormValues;
}

export function validateInviteForm(formData: FormData) {
  return validateInviteValues(readInviteFormValues(formData));
}
