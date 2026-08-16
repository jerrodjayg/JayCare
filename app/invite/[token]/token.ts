import { createHash } from "node:crypto";

const RAW_INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isValidRawInviteToken(token: string): boolean {
  return RAW_INVITE_TOKEN_PATTERN.test(token);
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
