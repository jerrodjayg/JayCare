"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  createOrganization,
  type CreateOrganizationState,
} from "@/app/internal/organizations/new/actions";
import {
  fieldNames,
  type FieldErrors,
  type OrganizationFieldName,
  validateField,
} from "@/app/internal/organizations/new/validation";
import styles from "@/app/internal/internal.module.css";

const initialState: CreateOrganizationState = { status: "idle" };

type FieldProps = {
  name: OrganizationFieldName;
  label: string;
  placeholder: string;
  error?: string;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
  maxLength: number;
  required?: boolean;
  onFieldChange: (name: OrganizationFieldName, value: string) => void;
  onFieldBlur: (name: OrganizationFieldName, value: string) => void;
};

function FormField({
  name,
  label,
  placeholder,
  error,
  type = "text",
  autoComplete,
  maxLength,
  required = true,
  onFieldChange,
  onFieldBlur,
}: FieldProps) {
  const errorId = `${name}-error`;

  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        placeholder={placeholder}
        required={required}
        maxLength={maxLength}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onFieldChange(name, event.currentTarget.value)}
        onBlur={(event) => onFieldBlur(name, event.currentTarget.value)}
      />
      {error ? (
        <p id={errorId} className={styles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CreateOrganizationForm({ submissionId }: { submissionId: string }) {
  const [state, formAction, isPending] = useActionState(
    createOrganization,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);
  const copyResetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [isValid, setIsValid] = useState(false);
  const [clientErrors, setClientErrors] = useState<FieldErrors>({});
  const [touchedFields, setTouchedFields] = useState<
    Partial<Record<OrganizationFieldName, boolean>>
  >({});
  const [copied, setCopied] = useState(false);
  const succeeded = state.status === "success";

  useEffect(() => {
    if (!isPending && !succeeded) submittingRef.current = false;
  }, [isPending, succeeded, state]);

  useEffect(() => {
    return () => {
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
    };
  }, []);

  function updateValidity() {
    const form = formRef.current;
    if (form) setIsValid(form.checkValidity());
  }

  function markField(
    name: OrganizationFieldName,
    value: string,
    alwaysShow: boolean,
  ) {
    const error = validateField(name, value);
    setClientErrors((current) => ({ ...current, [name]: error }));
    if (alwaysShow) {
      setTouchedFields((current) => ({ ...current, [name]: true }));
    }
    queueMicrotask(updateValidity);
  }

  function displayedError(name: OrganizationFieldName) {
    if (touchedFields[name]) return clientErrors[name];
    return state.fieldErrors?.[name];
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (submittingRef.current || succeeded) {
      event.preventDefault();
      return;
    }

    if (!submissionId) {
      event.preventDefault();
      return;
    }

    const formData = new FormData(event.currentTarget);
    const errors: FieldErrors = {};
    const allTouched: Partial<Record<OrganizationFieldName, boolean>> = {};

    for (const name of fieldNames) {
      const error = validateField(name, String(formData.get(name) ?? ""));
      if (error) errors[name] = error;
      allTouched[name] = true;
    }

    setClientErrors(errors);
    setTouchedFields(allTouched);

    if (Object.keys(errors).length > 0 || !event.currentTarget.checkValidity()) {
      event.preventDefault();
      return;
    }

    submittingRef.current = true;
  }

  async function copyInviteLink() {
    if (!state.inviteUrl) return;

    try {
      await navigator.clipboard.writeText(state.inviteUrl);
      setCopied(true);
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
      copyResetTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      className={styles.form}
      onSubmit={handleSubmit}
      noValidate
    >
      <input type="hidden" name="submissionId" value={submissionId} />
      <fieldset className={styles.fieldset} disabled={isPending || succeeded}>
        <section className={styles.formSection} aria-labelledby="org-info-title">
          <h2 id="org-info-title">Organization information</h2>

          <FormField
            name="organizationName"
            label="Organization Name"
            placeholder="Enter organization name"
            maxLength={200}
            autoComplete="organization"
            error={displayedError("organizationName")}
            onFieldChange={(name, value) => markField(name, value, false)}
            onFieldBlur={(name, value) => markField(name, value, true)}
          />

          <div className={styles.field}>
            <label htmlFor="organizationType">Organization Type</label>
            <select
              id="organizationType"
              name="organizationType"
              required
              defaultValue=""
              aria-invalid={Boolean(displayedError("organizationType"))}
              aria-describedby={
                displayedError("organizationType")
                  ? "organizationType-error"
                  : undefined
              }
              onChange={(event) =>
                markField("organizationType", event.currentTarget.value, true)
              }
              onBlur={(event) =>
                markField("organizationType", event.currentTarget.value, true)
              }
            >
              <option value="" disabled>
                Select organization type
              </option>
              <option value="hospital">Hospital</option>
              <option value="clinic">Clinic</option>
              <option value="urgent_care">Urgent Care</option>
              <option value="private_practice">Private Practice</option>
              <option value="other">Other</option>
            </select>
            {displayedError("organizationType") ? (
              <p id="organizationType-error" className={styles.fieldError}>
                {displayedError("organizationType")}
              </p>
            ) : null}
          </div>

          <div className={styles.twoColumnGrid}>
            <FormField
              name="companyPhone"
              label="Company Phone Number"
              placeholder="Enter company phone"
              type="tel"
              maxLength={50}
              autoComplete="tel"
              error={displayedError("companyPhone")}
              onFieldChange={(name, value) => markField(name, value, false)}
              onFieldBlur={(name, value) => markField(name, value, true)}
            />
            <FormField
              name="recipientEmail"
              label="Recipient Email"
              placeholder="Enter email address"
              type="email"
              maxLength={320}
              autoComplete="email"
              error={displayedError("recipientEmail")}
              onFieldChange={(name, value) => markField(name, value, false)}
              onFieldBlur={(name, value) => markField(name, value, true)}
            />
          </div>
        </section>

        <section
          className={styles.formSection}
          aria-labelledby="org-address-title"
        >
          <h2 id="org-address-title">Organization Address</h2>
          <FormField
            name="addressLine1"
            label="Address Line 1"
            placeholder="Enter street address"
            maxLength={250}
            autoComplete="address-line1"
            error={displayedError("addressLine1")}
            onFieldChange={(name, value) => markField(name, value, false)}
            onFieldBlur={(name, value) => markField(name, value, true)}
          />
          <FormField
            name="addressLine2"
            label="Address Line 2 (Optional)"
            placeholder="Enter suite, floor, or unit"
            maxLength={250}
            required={false}
            autoComplete="address-line2"
            error={displayedError("addressLine2")}
            onFieldChange={(name, value) => markField(name, value, false)}
            onFieldBlur={(name, value) => markField(name, value, true)}
          />
          <div className={styles.threeColumnGrid}>
            <FormField
              name="city"
              label="City"
              placeholder="Enter city"
              maxLength={120}
              autoComplete="address-level2"
              error={displayedError("city")}
              onFieldChange={(name, value) => markField(name, value, false)}
              onFieldBlur={(name, value) => markField(name, value, true)}
            />
            <FormField
              name="state"
              label="State / Province"
              placeholder="Enter state or province"
              maxLength={120}
              autoComplete="address-level1"
              error={displayedError("state")}
              onFieldChange={(name, value) => markField(name, value, false)}
              onFieldBlur={(name, value) => markField(name, value, true)}
            />
            <FormField
              name="postalCode"
              label="ZIP / Postal Code"
              placeholder="Enter ZIP or postal code"
              maxLength={32}
              autoComplete="postal-code"
              error={displayedError("postalCode")}
              onFieldChange={(name, value) => markField(name, value, false)}
              onFieldBlur={(name, value) => markField(name, value, true)}
            />
          </div>
          <FormField
            name="country"
            label="Country"
            placeholder="Enter country"
            maxLength={120}
            autoComplete="country-name"
            error={displayedError("country")}
            onFieldChange={(name, value) => markField(name, value, false)}
            onFieldBlur={(name, value) => markField(name, value, true)}
          />
        </section>
      </fieldset>

      <section className={styles.inviteCard} aria-labelledby="invite-link-title">
        <h2 id="invite-link-title">Invite Link</h2>
        <p>
          {succeeded
            ? "Copy this link and share it with the organization’s main contact."
            : "The secure invite link will appear after the organization is created."}
        </p>
        <div className={styles.inviteControl}>
          <span className={styles.linkIcon} aria-hidden="true">
            ↗
          </span>
          <input
            aria-label="Generated invite link"
            readOnly
            value={state.inviteUrl ?? ""}
            placeholder="Invite link will appear here"
          />
          <button
            type="button"
            className={styles.copyButton}
            disabled={!state.inviteUrl}
            onClick={copyInviteLink}
          >
            {copied ? "Copied" : "Copy Link"}
          </button>
        </div>
      </section>

      {state.message ? (
        <p
          className={succeeded ? styles.successMessage : styles.formMessage}
          role={succeeded ? "status" : "alert"}
        >
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        className={styles.submitButton}
        disabled={!isValid || !submissionId || isPending || succeeded}
      >
        <span>
          {isPending
            ? "Creating Organization…"
            : succeeded
              ? "Organization Created"
              : "Create Organization"}
        </span>
        <span aria-hidden="true">→</span>
      </button>

      {succeeded ? (
        <button
          type="button"
          className={styles.createAnotherButton}
          onClick={() => window.location.reload()}
        >
          Create Another Organization
        </button>
      ) : null}
    </form>
  );
}
