"use client";

import {
  type FormEvent,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";

import type {
  InviteAcceptanceState,
} from "@/app/invite/[token]/actions";
import {
  getPasswordRequirements,
  inviteFieldMaximums,
  readInviteFormValues,
  validateInviteValues,
} from "@/app/invite/[token]/validation";

import styles from "@/app/invite/[token]/invite.module.css";

const initialState: InviteAcceptanceState = { status: "idle" };

type InviteAction = (
  previousState: InviteAcceptanceState,
  formData: FormData,
) => Promise<InviteAcceptanceState>;

type FormFieldProps = {
  name: "firstName" | "lastName" | "phoneNumber";
  label: string;
  placeholder: string;
  autoComplete: string;
  type?: "text" | "tel";
  maxLength: number;
  error?: string;
  onInput: () => void;
};

function FormField({
  name,
  label,
  placeholder,
  autoComplete,
  type = "text",
  maxLength,
  error,
  onInput,
}: FormFieldProps) {
  const errorId = `${name}-error`;

  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required
        maxLength={maxLength}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onInput={onInput}
      />
      {error ? (
        <p id={errorId} className={styles.fieldError} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function InviteAcceptanceForm({ action }: { action: InviteAction }) {
  const [state, formAction, isPending] = useActionState(action, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isValid, setIsValid] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);

  const passwordRequirements = getPasswordRequirements(password);
  const passwordError = state?.fieldErrors?.password;
  const passwordDescription = passwordError
    ? "password-requirements password-error"
    : "password-requirements";
  const confirmError =
    confirmTouched && confirmPassword && password !== confirmPassword
      ? "Passwords do not match."
      : state?.fieldErrors?.confirmPassword;
  const inviteIsInvalid = state?.status === "invalid_invite";

  useEffect(() => {
    if (!isPending) submittingRef.current = false;
  }, [isPending, state]);

  function updateValidity() {
    const form = formRef.current;
    if (!form) return;

    const values = readInviteFormValues(new FormData(form));
    setIsValid(Boolean(validateInviteValues(values).data));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (submittingRef.current || inviteIsInvalid) {
      event.preventDefault();
      return;
    }

    setConfirmTouched(true);
    const result = validateInviteValues(
      readInviteFormValues(new FormData(event.currentTarget)),
    );

    if (!result.data || !event.currentTarget.checkValidity()) {
      event.preventDefault();
      setIsValid(false);
      return;
    }

    submittingRef.current = true;
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      className={styles.form}
      onSubmit={handleSubmit}
      noValidate
    >
      <fieldset disabled={isPending || inviteIsInvalid}>
        <FormField
          name="firstName"
          label="First Name"
          placeholder="Enter first name"
          autoComplete="given-name"
          maxLength={inviteFieldMaximums.firstName}
          error={state?.fieldErrors?.firstName}
          onInput={updateValidity}
        />

        <FormField
          name="lastName"
          label="Last Name"
          placeholder="Enter last name"
          autoComplete="family-name"
          maxLength={inviteFieldMaximums.lastName}
          error={state?.fieldErrors?.lastName}
          onInput={updateValidity}
        />

        <FormField
          name="phoneNumber"
          label="Phone Number"
          placeholder="Enter phone number"
          autoComplete="tel"
          type="tel"
          maxLength={inviteFieldMaximums.phoneNumber}
          error={state?.fieldErrors?.phoneNumber}
          onInput={updateValidity}
        />

        <div className={styles.passwordRow}>
          <div className={styles.passwordFields}>
            <div className={styles.field}>
              <label htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                placeholder="Create a password"
                autoComplete="new-password"
                required
                maxLength={inviteFieldMaximums.password}
                aria-invalid={Boolean(passwordError)}
                aria-describedby={passwordDescription}
                value={password}
                onChange={(event) => {
                  setPassword(event.currentTarget.value);
                  queueMicrotask(updateValidity);
                }}
              />
              {passwordError ? (
                <p id="password-error" className={styles.fieldError} role="alert">
                  {passwordError}
                </p>
              ) : null}
            </div>

            <div className={styles.field}>
              <label htmlFor="confirmPassword">Confirm Password</label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                placeholder="Confirm your password"
                autoComplete="new-password"
                required
                maxLength={inviteFieldMaximums.confirmPassword}
                aria-invalid={Boolean(confirmError)}
                aria-describedby={
                  confirmError ? "confirm-password-error" : undefined
                }
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.currentTarget.value);
                  queueMicrotask(updateValidity);
                }}
                onBlur={() => setConfirmTouched(true)}
              />
              {confirmError ? (
                <p
                  id="confirm-password-error"
                  className={styles.fieldError}
                  role="alert"
                >
                  {confirmError}
                </p>
              ) : null}
            </div>
          </div>

          <ul
            id="password-requirements"
            className={styles.passwordChecklist}
            aria-label="Password requirements"
            aria-live="polite"
          >
            <PasswordRequirement
              met={passwordRequirements.minimumLength}
              label="At least 8 characters"
            />
            <PasswordRequirement
              met={passwordRequirements.hasNumber}
              label="Includes a number"
            />
            <PasswordRequirement
              met={passwordRequirements.hasUppercase}
              label="Includes an uppercase letter"
            />
          </ul>
        </div>
      </fieldset>

      {state?.message ? (
        <p
          className={
            state.status === "confirmation_required"
              ? styles.statusMessage
              : styles.formMessage
          }
          role={state.status === "confirmation_required" ? "status" : "alert"}
        >
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        className={styles.submitButton}
        disabled={!isValid || isPending || inviteIsInvalid}
      >
        {isPending ? "Joining Organization…" : "Join Organization"}
      </button>

      <p className={styles.terms}>
        By joining, you agree to JayCare&apos;s{" "}
        <span>Terms of Service</span>
        <br />
        and <span>Privacy Policy</span>
      </p>
    </form>
  );
}

function PasswordRequirement({ met, label }: { met: boolean; label: string }) {
  return (
    <li
      className={met ? styles.requirementMet : undefined}
      aria-label={`${label}: ${met ? "met" : "not met"}`}
    >
      <span aria-hidden="true">✓</span>
      {label}
    </li>
  );
}
