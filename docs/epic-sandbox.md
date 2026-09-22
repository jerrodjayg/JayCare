# Epic sandbox: first Patient pull

> Historical milestone notes below. The user has confirmed the sandbox launch and Patient retrieval work. The current backend now builds normalized visits; see [Epic visit backend](./epic-visits.md) for required migration/configuration, scopes, manual refresh, and debug verification. Statements below about discarded tokens and Patient-only scopes describe the previous implementation.

## Latest browser test

After repeated HTTP 401 / invalid_client with Basic authentication despite the user's credential-save and redeploy checks, a local compatibility test now prefers client_secret_post when Epic advertises it. This uses the existing form-body authentication implementation over HTTPS. Basic remains supported when POST authentication is not advertised. The chosen method is shown in token errors; no secret is shown or logged. This is a diagnostic experiment, not a confirmed fix. Deploy and use a fresh launch without rotating credentials again. There is no automatic retry of an authorization code.

The user's screenshots now confirm the launch route is deployed and an Epic launch reaches the callback's token exchange. The exchange fails; no patient retrieval is proven. The earlier 404 observations below are historical.

Added safe token-failure diagnostics locally: HTTP status plus an allowlisted OAuth error code, or a generic network/invalid-JSON indicator. No raw response, error description, code, secret, token, or URL is logged or displayed. Deploy this change and start a fresh LaunchPad launch to obtain the diagnostic; do not refresh the old callback.

- invalid_client: check the matching non-production client ID and Sandbox Client Secret in the deployed Vercel environment.
- invalid_grant: check fresh code, exact redirect registration, and PKCE; this does not by itself identify which check failed.
- Network/timeout: the request did not yield a usable HTTP response; credential rejection is not established.

Nine protocol tests pass, including diagnostic redaction and no automatic code retry. The actual upstream failure is still unknown.

## Verified status — 2026-09-11

**Both live routes returned HTTP 404:** https://www.jaycare.ai/ehr/launch and https://www.jaycare.ai/ehr/callback. Deploy the integration to the deployment serving www.jaycare.ai before testing.

Reviewed the routes, utils/epic, tests, proxy exclusion, and existing project guide. Epic's live R4 SMART discovery returned 200 and supports the existing confidential-client authentication, S256 PKCE, and SMART v2.

Changed the request to **launch user/Patient.r** to align with the stated clinician-facing SMART v2 registration. The old request used SMART v1 syntax and standalone patient-selection scope. No additional logging was needed; existing errors identify the failing protocol stage without exposing upstream bodies.

The user supplied the non-production client ID below. Vercel values and Epic's actual Incoming APIs list have not been independently verified. **No live authorization, token exchange, or Patient read has been completed.** In-app browser automation was unavailable.

## Exact tool and values

Sign in to Epic's developer portal and open [SMART on FHIR (OAuth 2.0) → Try It](https://fhir.epic.com/Documentation?docId=launching). This opens **LaunchPad**, the recommended initial launch test. [Developer Testing Guide](https://fhir.epic.com/Documentation?docId=testingguide)

The public form and [LaunchPad script](https://fhir.epic.com/Scripts/launchpad.js) were inspected. Select your JayCare app from the dropdown. The built-in **SMART on FHIR test** app resets the launch URL to Epic's receiver.

| Field / setting | Value |
| --- | --- |
| LaunchPad application | Your registered JayCare clinician/administrative app |
| Launch URL | https://www.jaycare.ai/ehr/launch |
| Select a patient | **Cadence, Anna** |
| Optional OAuth context tokens | Blank; clear the dob=%DOB%&user=%SYSLOGIN% sample |
| Registration: audience | Clinicians or Administrative Users |
| Registration: default FHIR version | R4 |
| Registration: SMART scope version | SMART v2 |
| Registration: incoming API | **Patient.Read (R4)** |
| Registration: redirect URL | https://www.jaycare.ai/ehr/callback |
| Vercel EPIC_CLIENT_ID | acbab114-0759-4a51-bfc1-b356feebdc88 |
| Vercel EPIC_CLIENT_SECRET | Same app's Sandbox Client Secret, server-side only |
| Vercel EPIC_REDIRECT_URI | https://www.jaycare.ai/ehr/callback |
| Requested scopes | launch user/Patient.r |
| Expected issuer | https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4 |

There is **no separate client-ID or callback field** in the current LaunchPad form. Select the app; JayCare supplies those values during authorization. Do not enter the client secret into an AES field, which belongs to the separate encrypted HTTP GET tool.

Other clinician choices currently include **Clin Doc, Henry**, **Grand Central, John**, **Optime, Omar**, and **Nelson, Kyle**. Anna's selection identifier Z4529 is not a FHIR ID to hardcode. Epic generates the launch token and patient context.

If the deep link shows a document-not-found shell, use Epic's site navigation to SMART on FHIR (OAuth 2.0), then Try It.

## API and scope sufficiency

**Patient.Read (R4) is sufficient if actually enabled and granted.** Audience/version/confidential settings alone do not prove this. Check Build Apps → JayCare → Incoming APIs and confirm this exact API. Save/mark ready for sandbox and allow up to an hour for registration changes to sync. [Epic registration guide](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess)

The callback only calls GET {iss}/Patient/{token.patient}. Patient.Search, encounter, identity, and offline permissions are unnecessary. The user/Patient.r scope permits Patient reads under the clinician's permissions; the code only reads the launched patient and checks the response ID. The launch scope obtains EHR context; launch/patient is for standalone patient selection. [SMART v2 scope definitions](https://hl7.org/fhir/smart-app-launch/STU2.2/scopes-and-launch-context.html)

## Browser checklist

1. Confirm the registration values above, particularly Patient.Read (R4) and the non-production client ID.
2. Deploy the integration to **www.jaycare.ai**, including the existing proxy.ts exclusion for /ehr. Set all three server-side EPIC variables for that deployment; redeploy after variable changes.
3. Open /ehr/launch directly. Expect JayCare's **Unable to open Epic patient** screen with a missing iss error, not 404. Open /ehr/callback directly and expect a missing state error. A configuration error means the deployed environment still needs correction. These are readiness checks, not valid launches.
4. Sign in to Epic's developer portal, open SMART on FHIR (OAuth 2.0) → Try It, and select **JayCare**.
5. Select **Cadence, Anna**, enter the launch URL, and clear optional custom context tokens.
6. Click **Launch** and allow the new tab. If blocked, use **Generate URL Only** and open that fresh URL in a top-level tab. Never invent or reuse a launch string.
7. Let authorization return to /ehr/callback; complete consent if offered. Keep the same browser and finish within ten minutes.
8. **Pass only when JayCare displays “Epic connection successful” and Anna Cadence**, matching the selected sandbox patient. The name must come from Epic's Patient response. A token alone or Epic's built-in API Try It result is not a pass.
9. Record time, deployment revision, selected patient, and pass/fail without callback query strings or tokens. Relaunch with **Clin Doc, Henry** to confirm the patient changes.

If a Patient has no name and the screen displays **Not provided**, the name milestone has not passed. Refreshing the callback requires a fresh launch because the transaction cookie is cleared and codes are single-use.

## Credentials and Hyperdrive

Use **your developer account** for Epic's portal. Normal EHR launch carries simulated user context and should not require a sandbox clinician login. An unexpected login prompt warrants checking launch scope/token. [Epic OAuth and troubleshooting](https://fhir.epic.com/Documentation?docId=oauth2)

Epic publicly lists **FHIR / EpicFhir11!** and **FHIRTWO / EpicFhir11!** for **provider-facing standalone** testing. These are not portal or Hyperdrive credentials and are unnecessary for this LaunchPad EHR flow. MyChart credentials apply to patient-facing workflows. [Sandbox Test Data](https://fhir.epic.com/Documentation?docId=testpatients)

The [Hyperdrive Test Harness](https://open.epic.com/Hyperdrive) is optional for later embedded-client testing; its [download/credential request page](https://open.epic.com/Hyperdrive/HyperdriveDownload) requires login. It does not provide full Epic UI/workflows. A full sandbox chart workflow is not required for this milestone.

Use a **top-level tab**. JayCare's SameSite=Lax cookie and frame-ancestors 'none' currently preclude iframe use.

## Troubleshooting and security

| Failure | Check |
| --- | --- |
| 404 | Deployment revision, branch, and www domain assignment |
| Not configured | Vercel environment scope and redeployment |
| Epic test receiver opens | Choose JayCare, not SMART on FHIR test |
| Unsupported issuer | R4 app default and public Epic sandbox |
| Missing session | Same exact launch/callback origin, cookies, top-level tab, ten-minute expiry, no intervening launch |
| Authorization failure | Correct app, fresh launch, SMART v2, API registration and sync |
| Token exchange failure | Matching non-production ID/secret, exact redirect, fresh code |
| Missing patient context | Select a clinician patient in LaunchPad |
| Patient read failure | Patient.Read (R4) enabled/granted and synced |

Tokens stay server-side and are not persisted. The encrypted HttpOnly transaction cookie holds state/PKCE/issuer/expiry, not tokens or demographics, and works across Vercel instances. New launches replace pending transactions. Escaping, private/no-store, no-referrer, endpoint allowlists, timeouts, state, PKCE, and redirect rejection remain in place.

Do not log secrets, access/refresh tokens, codes, raw callback URLs, or patient records. No additional FHIR resources, database writes, or summary generation were added.

Validation passed: all 8 Epic protocol tests, TypeScript checking, targeted ESLint, and the production build (which lists both /ehr routes). Tests required permission for child-process execution; the build required network access for existing Google Fonts. These checks cannot prove live Epic authorization or the final acceptance criterion.
