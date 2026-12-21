import "server-only";
import { encryptSession, decryptSession } from "./session-crypto";
import { getConfig } from "./server";
import { EpicError, validateIssuer, parameter } from "./smart";
export const PENDING_COOKIE = "jaycare_epic_pending";
export function pendingLaunch(params: URLSearchParams) {
  const issuer = validateIssuer(parameter(params, "iss"));
  const launch = parameter(params, "launch", 1200);
  return encryptSession({ issuer, launch, expires: Date.now() + 600000 }, "pending-launch", getConfig());
}
export function resumeLaunch(value: string | undefined) {
  if (!value || value.length > 3800) throw new EpicError("Launch expired. Open JayCare from Epic again.", 401);
  const pending = decryptSession<{ issuer: string; launch: string; expires: number }>(value, "pending-launch", getConfig());
  if (!Number.isFinite(pending.expires) || pending.expires <= Date.now()) throw new EpicError("Launch expired. Open JayCare from Epic again.", 401);
  return new URLSearchParams({ iss: validateIssuer(pending.issuer), launch: pending.launch });
}
