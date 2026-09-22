import { createCipheriv, createDecipheriv, createHash, hkdfSync } from "node:crypto";
import { randomBytes } from "node:crypto";
import { EpicError, type EpicConfig } from "./smart.ts";

const key = (config: EpicConfig) => Buffer.from(hkdfSync("sha256", config.clientSecret, config.clientId,
  `jaycare/epic/server-session/v1:${config.redirectUri}`, 32));
export const sessionHash = (id: string) => createHash("sha256").update(id).digest("hex");
export function encryptSession(value: unknown, idHash: string, config: EpicConfig): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(config), iv);
  cipher.setAAD(Buffer.from(idHash));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}
export function decryptSession<T>(encrypted: string, idHash: string, config: EpicConfig): T {
  try {
    const bytes = Buffer.from(encrypted, "base64url"), decipher = createDecipheriv("aes-256-gcm", key(config), bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(idHash));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8")) as T;
  } catch { throw new EpicError("Epic session is invalid. Relaunch JayCare from Epic.", 401); }
}
