import { createHash, createHmac } from "node:crypto";

type ImportInput = {
  actor: string; organization: string; connection: string; artifact: string;
  clientId: string; issuer: string; importKey: string; snapshot: string; expires: number;
};

const digest = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

// Called by the server-only artifact service. Fixed-width hashes keep arbitrary
// strings out of the delimited signing format. SQL reconstructs it using auth.uid().
export function signImport(input: ImportInput, keyId: string | undefined, secret: string | undefined) {
  if (!keyId || !/^[a-z0-9_-]{1,48}$/.test(keyId) || !secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("Epic import signing is unavailable");
  }
  const issuer = input.issuer.replace(/\/$/, "");
  if (Buffer.byteLength(input.snapshot) > 16 * 1024 * 1024 || Buffer.byteLength(input.clientId) > 1024) {
    throw new Error("Epic import exceeds the supported size");
  }
  const message = ["jaycare.epic.import.v1", keyId, input.actor.toLowerCase(), input.organization.toLowerCase(),
    input.connection.toLowerCase(), input.artifact.toLowerCase(), input.importKey, digest(input.clientId),
    digest(issuer), digest(input.snapshot), input.expires].join("|");
  return {
    p_key_id: keyId, p_org: input.organization, p_connection: input.connection, p_artifact: input.artifact,
    p_import_key: input.importKey, p_client: input.clientId, p_issuer: issuer, p_snapshot: input.snapshot,
    p_expires: input.expires, p_signature: createHmac("sha256", Buffer.from(secret, "hex")).update(message).digest("hex"),
  };
}
