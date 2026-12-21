import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { startLaunch, finishLaunch, exchangeLaunch, SANDBOX_ISSUER, VISIT_SCOPES, escapeHtml, type EpicConfig } from "../utils/epic/smart.ts";

const config: EpicConfig = { clientId: "sandbox-client", clientSecret: "secret/with+symbols", redirectUri: "https://jaycare.example/ehr/callback" };
const authorize = "https://fhir.epic.com/interconnect-fhir-oauth/oauth2/authorize";
const tokenEndpoint = "https://fhir.epic.com/interconnect-fhir-oauth/oauth2/token";
const discovery = { authorization_endpoint: authorize, token_endpoint: tokenEndpoint,
  token_endpoint_auth_methods_supported: ["client_secret_basic"], code_challenge_methods_supported: ["S256"] };
const launchParams = () => new URLSearchParams({ iss: SANDBOX_ISSUER, launch: "opaque-launch" });
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const discover: typeof fetch = async () => json(discovery);
const callback = (url: string) => new URLSearchParams({ state: new URL(url).searchParams.get("state")!, code: "one-use-code" });

test("sealed launch preserves the server-established provider and connection binding", async () => {
  const binding = { userId: "provider-one", connectionId: "connection-one", organizationId: "organization-one" };
  const launch = await startLaunch(launchParams(), config, discover, binding);
  assert.ok(!launch.authorizationUrl.includes("provider-one"));
  const session = await exchangeLaunch(callback(launch.authorizationUrl), launch.cookie, config, async () => json({
    access_token: "test-token", token_type: "Bearer", patient: "p1", encounter: "e1", expires_in: 300,
  }));
  assert.deepEqual(session.binding, binding);
});

test("visit session retains validated launch context and capped expiry, never a refresh token", async () => {
  const launch = await startLaunch(launchParams(), config, discover);
  const before = Date.now();
  const session = await exchangeLaunch(callback(launch.authorizationUrl), launch.cookie, config, async () => json({
    access_token: "token", refresh_token: "discard", token_type: "Bearer", patient: "p1", encounter: "e1", expires_in: 7200,
    fhirContext: [{ reference: "ServiceRequest/ref1" }, { reference: "https://evil.example/ServiceRequest/ref2" }],
  }));
  assert.equal(session.patientId, "p1"); assert.equal(session.encounterId, "e1");
  assert.deepEqual(session.referralReferences, ["ServiceRequest/ref1"]);
  assert.ok(session.expiresAt >= before + 3600000 && session.expiresAt <= Date.now() + 3600000);
  assert.ok(!JSON.stringify(session).includes("discard"));
  await assert.rejects(exchangeLaunch(callback(launch.authorizationUrl), launch.cookie, config, async () => json({
    access_token: "token", token_type: "Bearer", patient: "p1", encounter: "../wrong",
  })), /invalid encounter/);
});

test("complete EHR launch discovers endpoints, uses confidential auth and PKCE, and returns only demographics", async () => {
  let calls = 0;
  let challenge = "";
  const fetcher: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    if (calls === 1) {
      assert.equal(url, `${SANDBOX_ISSUER}/.well-known/smart-configuration`);
      return json(discovery);
    }
    if (calls === 2) {
      assert.equal(url, tokenEndpoint);
      assert.equal(init?.method, "POST");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("Authorization"), `Basic ${Buffer.from("sandbox-client:secret%2Fwith%2Bsymbols").toString("base64")}`);
      const body = init?.body as URLSearchParams;
      assert.equal(body.get("redirect_uri"), config.redirectUri);
      assert.equal(body.get("code"), "one-use-code");
      assert.equal(createHash("sha256").update(body.get("code_verifier")!).digest("base64url"), challenge);
      return json({ access_token: "server-only-token", token_type: "Bearer", patient: "patient-123", refresh_token: "discard-me" });
    }
    assert.equal(url, `${SANDBOX_ISSUER}/Patient/patient-123`);
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer server-only-token");
    return json({ resourceType: "Patient", id: "patient-123", name: [{ use: "official", given: ["Sandbox", "A"], family: "Patient" }], birthDate: "1970-01-01", gender: "female", telecom: [{ value: "not-returned" }] });
  };
  const launch = await startLaunch(launchParams(), config, fetcher);
  const query = new URL(launch.authorizationUrl).searchParams;
  challenge = query.get("code_challenge")!;
  assert.equal(query.get("aud"), SANDBOX_ISSUER);
  assert.equal(query.get("launch"), "opaque-launch");
  assert.equal(query.get("scope"), VISIT_SCOPES);
  assert.equal(query.get("code_challenge_method"), "S256");
  assert.ok(!launch.cookie.includes(query.get("state")!));
  assert.ok(!launch.authorizationUrl.includes(config.clientSecret));
  const patient = await finishLaunch(callback(launch.authorizationUrl), launch.cookie, config, fetcher);
  assert.deepEqual(patient, { id: "patient-123", name: "Sandbox A Patient", birthDate: "1970-01-01", gender: "female" });
  assert.equal(calls, 3);
});

test("missing, duplicate, or untrusted launch parameters fail before networking", async () => {
  const neverFetch: typeof fetch = async () => { assert.fail("must not fetch"); };
  for (const params of [new URLSearchParams(), new URLSearchParams({ iss: SANDBOX_ISSUER }),
    new URLSearchParams({ iss: "http://127.0.0.1", launch: "x" }),
    new URLSearchParams({ iss: `${SANDBOX_ISSUER}?redirect=evil`, launch: "x" }),
    new URLSearchParams(`iss=${encodeURIComponent(SANDBOX_ISSUER)}&launch=x&launch=y`)]) {
    await assert.rejects(startLaunch(params, config, neverFetch));
  }
});

test("discovery rejects external endpoints and unsupported security methods", async () => {
  for (const patch of [{ token_endpoint: "https://attacker.example/token" },
    { authorization_endpoint: "https://fhir.epic.com.attacker.example/authorize" },
    { code_challenge_methods_supported: ["plain"] }, { token_endpoint_auth_methods_supported: ["none"] }]) {
    await assert.rejects(startLaunch(launchParams(), config, async () => json({ ...discovery, ...patch })));
  }
  await assert.rejects(startLaunch(launchParams(), config, async () => json({ secret: "upstream-details" }, 500)), /Unable to discover/);
});

test("missing cookie, tampering, wrong state, different secret and expired transactions reject before token exchange", async () => {
  const launch = await startLaunch(launchParams(), config, discover);
  const params = callback(launch.authorizationUrl);
  const neverFetch: typeof fetch = async () => { assert.fail("must not exchange"); };
  for (const cookie of [undefined, "tampered", `${launch.cookie.slice(0, 20)}X${launch.cookie.slice(21)}`]) {
    await assert.rejects(finishLaunch(params, cookie, config, neverFetch));
  }
  await assert.rejects(finishLaunch(new URLSearchParams({ state: "x".repeat(43), code: "x" }), launch.cookie, config, neverFetch));
  await assert.rejects(finishLaunch(params, launch.cookie, { ...config, clientSecret: "different" }, neverFetch));
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 601_000;
    await assert.rejects(finishLaunch(params, launch.cookie, config, neverFetch), /expired/);
  } finally { Date.now = realNow; }
});

test("authorization denial, missing code and duplicate state reject without exposing upstream descriptions", async () => {
  const launch = await startLaunch(launchParams(), config, discover);
  const neverFetch: typeof fetch = async () => { assert.fail("must not exchange"); };
  const params = callback(launch.authorizationUrl);
  params.set("error", "access_denied");
  params.set("error_description", "private-upstream-details");
  await assert.rejects(finishLaunch(params, launch.cookie, config, neverFetch), /Epic authorization was denied or failed/);
  params.delete("error"); params.delete("code");
  await assert.rejects(finishLaunch(params, launch.cookie, config, neverFetch), /code parameter/);
  params.append("state", "duplicate");
  await assert.rejects(finishLaunch(params, launch.cookie, config, neverFetch), /state parameter/);
});

test("failed tokens and invalid patient context never initiate FHIR requests", async () => {
  const launch = await startLaunch(launchParams(), config, discover);
  for (const value of [{}, { access_token: "token", token_type: "Bearer" },
    { access_token: "token", token_type: "Bearer", patient: "../other" },
    { access_token: "token", token_type: "MAC", patient: "abc" }]) {
    let calls = 0;
    await assert.rejects(finishLaunch(callback(launch.authorizationUrl), launch.cookie, config, async () => { calls++; return json(value); }));
    assert.equal(calls, 1);
  }
  await assert.rejects(finishLaunch(callback(launch.authorizationUrl), launch.cookie, config,
    async () => json({ error_description: "private upstream error" }, 401)), /Epic token exchange failed/);
});

test("FHIR errors and patient identity mismatch fail safely", async () => {
  const launch = await startLaunch(launchParams(), config, discover);
  for (const response of [json({}, 403), json({ resourceType: "OperationOutcome" }), json({ resourceType: "Patient", id: "wrong" })]) {
    let calls = 0;
    await assert.rejects(finishLaunch(callback(launch.authorizationUrl), launch.cookie, config, async () =>
      ++calls === 1 ? json({ access_token: "token", token_type: "Bearer", patient: "abc" }) : response));
  }
});

test("token diagnostics distinguish failures without exposing upstream secrets or retrying codes", async () => {
  const launch = await startLaunch(launchParams(), config, discover);
  for (const [response, expected] of [
    [json({ error: "invalid_client", error_description: "private-secret", access_token: "private-token" }, 401), "HTTP 401; invalid_client"],
    [json({ error: "invalid_grant", refresh_token: "private-refresh" }, 400), "HTTP 400; invalid_grant"],
    [json({ error: "private-secret" }, 400), "HTTP 400."],
    [new Response("private-secret", { status: 502 }), "HTTP 502."],
    [new Response("private-secret"), "HTTP 200; invalid JSON response"],
  ] as const) {
    let calls = 0;
    await assert.rejects(finishLaunch(callback(launch.authorizationUrl), launch.cookie, config,
      async () => { calls++; return response; }), (error: Error) => {
      assert.ok(error.message.includes(expected));
      assert.ok(!error.message.includes("private-"));
      return true;
    });
    assert.equal(calls, 1);
  }
  await assert.rejects(finishLaunch(callback(launch.authorizationUrl), launch.cookie, config,
    async () => { throw new Error("private-secret"); }), /Diagnostic: network request failed or timed out\./);
});

test("client_secret_post is supported when advertised and omitted demographics have safe defaults", async () => {
  const launch = await startLaunch(launchParams(), config, async () => json({ ...discovery, token_endpoint_auth_methods_supported: ["client_secret_post"] }));
  let calls = 0;
  const result = await finishLaunch(callback(launch.authorizationUrl), launch.cookie, config, async (_url, init) => {
    if (++calls === 1) {
      assert.equal((init?.body as URLSearchParams).get("client_secret"), config.clientSecret);
      assert.equal(new Headers(init?.headers).get("Authorization"), null);
      return json({ access_token: "token", token_type: "Bearer", patient: "abc" });
    }
    return json({ resourceType: "Patient", id: "abc" });
  });
  assert.equal(result.name, "Not provided");
  assert.equal(result.birthDate, "Not provided");
  assert.equal(escapeHtml('<script>"&\'</script>'), "&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;");
});

test("when both methods are advertised, form-body authentication preserves secret characters and PKCE", async () => {
  const specialConfig = { ...config, clientSecret: "raw+/=&%:secret" };
  const launch = await startLaunch(launchParams(), specialConfig, async () => json({
    ...discovery, token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
  }));
  let calls = 0;
  await assert.rejects(finishLaunch(callback(launch.authorizationUrl), launch.cookie, specialConfig, async (_url, init) => {
    calls++;
    assert.equal(new Headers(init?.headers).get("Authorization"), null);
    const sent = new URLSearchParams(String(init?.body));
    assert.equal(sent.get("client_id"), specialConfig.clientId);
    assert.equal(sent.get("client_secret"), specialConfig.clientSecret);
    assert.equal(sent.get("redirect_uri"), specialConfig.redirectUri);
    assert.equal(createHash("sha256").update(sent.get("code_verifier")!).digest("base64url"),
      new URL(launch.authorizationUrl).searchParams.get("code_challenge"));
    return json({ error: "invalid_client" }, 401);
  }), /Authentication: client_secret_post\..*HTTP 401; invalid_client/);
  assert.equal(calls, 1);
});
