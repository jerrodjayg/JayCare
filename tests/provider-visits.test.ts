import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import {
  getProviderVisit,
  listProviderOrganizations,
  listProviderVisits,
  ProviderDataError,
  VISIT_LIST_LIMIT,
} from "../utils/provider/queries.ts";
import {
  formatVisitDate,
  getSummaryStatus,
  isProviderId,
  sourceTypeLabel,
} from "../utils/provider/presentation.ts";

const ORGANIZATION = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Synthetic clinic",
};
const OTHER_ORGANIZATION = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const PATIENT = "55555555-5555-4555-8555-555555555555";
const VISIT = "66666666-6666-4666-8666-666666666666";
const visitRow = {
  id: VISIT,
  organization_id: ORGANIZATION.id,
  patient_id: PATIENT,
  visit_date: "2026-08-03",
  summary_title: "Synthetic visit",
  patient: {
    id: PATIENT,
    first_name: "Jamie",
    last_name: "Rivera",
    date_of_birth: "1985-04-17",
  },
};

// Exercise the real Supabase query builder with an isolated fetch implementation.
// No test requests reach a database or external service.
function fixtureClient(handler: (url: URL) => unknown | Response) {
  const requests: URL[] = [];
  const client = createClient(
    "https://provider-test.invalid",
    "test-publishable-key",
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: async (input) => {
          const url = new URL(String(input));
          requests.push(url);
          const response = handler(url);
          return response instanceof Response
            ? response
            : new Response(JSON.stringify(response), {
                headers: { "content-type": "application/json" },
              });
        },
      },
    },
  );
  return { client, requests };
}

test("summary status distinguishes no summary, saved drafts, and sent records", () => {
  assert.equal(getSummaryStatus(null), "not_started");
  assert.equal(getSummaryStatus({ sent_at: null }), "draft");
  assert.equal(getSummaryStatus({ sent_at: "2026-08-03T10:00:00Z" }), "sent");
});

test("date-only values stay on the recorded calendar day", () => {
  assert.equal(formatVisitDate("2026-08-03"), "Aug 3, 2026");
  assert.equal(formatVisitDate("1985-04-17"), "Apr 17, 1985");
});

test("document labels handle unknown and object-prototype names as text", () => {
  assert.equal(sourceTypeLabel("visit_note"), "Visit note");
  assert.equal(
    sourceTypeLabel("discharge_instructions"),
    "Discharge instructions",
  );
  assert.equal(sourceTypeLabel("lab-result"), "lab result");
  assert.equal(sourceTypeLabel("__proto__"), "proto");
  assert.equal(sourceTypeLabel("constructor"), "constructor");
  assert.equal(sourceTypeLabel("toString"), "toString");
});

test("provider IDs reject malformed and injected URL values", () => {
  assert.equal(isProviderId(VISIT), true);
  for (const value of [
    "",
    "not-a-uuid",
    `${VISIT}/notes`,
    `id.eq.${VISIT}`,
    `${VISIT} `,
  ]) {
    assert.equal(isProviderId(value), false);
  }
});

test("membership lookup is pinned to the authenticated user's ID", async () => {
  const { client, requests } = fixtureClient(() => [
    { organization: ORGANIZATION },
  ]);
  assert.deepEqual(await listProviderOrganizations(client, USER), [
    ORGANIZATION,
  ]);
  assert.equal(requests[0].searchParams.get("user_id"), `eq.${USER}`);
});

test("no memberships and invalid visit IDs perform no clinical queries", async () => {
  const { client, requests } = fixtureClient(() => {
    throw new Error("Unexpected clinical query");
  });
  assert.equal(await getProviderVisit(client, [], VISIT), null);
  assert.equal(await getProviderVisit(client, [ORGANIZATION], "invalid"), null);
  assert.equal(requests.length, 0);
});

test("a missing or inaccessible visit does not trigger source or summary reads", async () => {
  const { client, requests } = fixtureClient(() => []);
  assert.equal(await getProviderVisit(client, [ORGANIZATION], VISIT), null);
  assert.equal(requests.length, 1);
  assert.equal(
    requests[0].searchParams.get("organization_id"),
    `in.(${ORGANIZATION.id})`,
  );
});

test("returned visits must belong to an authorized organization", async () => {
  const { client } = fixtureClient(() => [
    { ...visitRow, organization_id: OTHER_ORGANIZATION },
  ]);
  await assert.rejects(
    getProviderVisit(client, [ORGANIZATION], VISIT),
    ProviderDataError,
  );
});

test("returned patient details must match the selected visit's patient", async () => {
  const { client } = fixtureClient(() => [
    { ...visitRow, patient: { ...visitRow.patient, id: USER } },
  ]);
  await assert.rejects(
    getProviderVisit(client, [ORGANIZATION], VISIT),
    ProviderDataError,
  );
});

test("source and summary queries use organization, patient, and visit scope", async () => {
  const { client, requests } = fixtureClient((url) => {
    if (url.pathname.endsWith("/visits")) return [visitRow];
    if (url.pathname.endsWith("/visit_sources"))
      return [
        {
          id: "source",
          source_type: "visit_note",
          source_text: "Synthetic notes",
        },
      ];
    return [
      {
        content: "Synthetic summary",
        generated_at: "2026-08-03T10:00:00Z",
        sent_at: null,
      },
    ];
  });
  const result = await getProviderVisit(client, [ORGANIZATION], VISIT);
  assert.equal(result?.sources[0].text, "Synthetic notes");
  assert.equal(result?.summary?.content, "Synthetic summary");
  assert.equal(result?.summaryStatus, "draft");
  for (const url of requests.slice(1)) {
    assert.equal(
      url.searchParams.get("organization_id"),
      `eq.${ORGANIZATION.id}`,
    );
    assert.equal(url.searchParams.get("patient_id"), `eq.${PATIENT}`);
    assert.equal(url.searchParams.get("visit_id"), `eq.${VISIT}`);
  }
  assert.equal(
    requests
      .find((url) => url.pathname.endsWith("/visit_sources"))
      ?.searchParams.get("source_type"),
    "neq.visit_summary",
  );
});

test("a source query failure cannot masquerade as an empty visit", async () => {
  const { client } = fixtureClient((url) => {
    if (url.pathname.endsWith("/visits")) return [visitRow];
    if (url.pathname.endsWith("/summaries")) return [];
    return new Response(
      JSON.stringify({ message: "sensitive upstream content", code: "42501" }),
      { status: 403 },
    );
  });
  await assert.rejects(
    getProviderVisit(client, [ORGANIZATION], VISIT),
    (error: unknown) => {
      assert.ok(error instanceof ProviderDataError);
      assert.doesNotMatch(error.message, /sensitive/);
      return true;
    },
  );
});

test("empty visit lists avoid an unbounded summary lookup", async () => {
  const { client, requests } = fixtureClient(() => []);
  assert.deepEqual(await listProviderVisits(client, ORGANIZATION.id), {
    visits: [],
    hasMore: false,
  });
  assert.equal(requests.length, 1);
});

test("the visit list reads summary metadata only and assigns it to the correct visit", async () => {
  const otherVisit = "77777777-7777-4777-8777-777777777777";
  const { client, requests } = fixtureClient((url) =>
    url.pathname.endsWith("/visits")
      ? [visitRow, { ...visitRow, id: otherVisit }]
      : [{ visit_id: otherVisit, sent_at: null }],
  );
  const result = await listProviderVisits(client, ORGANIZATION.id);
  assert.deepEqual(
    result.visits.map((visit) => visit.summaryStatus),
    ["not_started", "draft"],
  );
  assert.equal(
    requests[0].searchParams.get("organization_id"),
    `eq.${ORGANIZATION.id}`,
  );
  assert.equal(
    requests[1].searchParams.get("organization_id"),
    `eq.${ORGANIZATION.id}`,
  );
  assert.doesNotMatch(
    requests[0].searchParams.get("select") ?? "",
    /date_of_birth|email|phone/,
  );
  assert.equal(requests[1].searchParams.get("select"), "visit_id,sent_at");
});

test("a visit list cannot include rows from a different organization", async () => {
  const { client } = fixtureClient(() => [
    { ...visitRow, organization_id: OTHER_ORGANIZATION },
  ]);
  await assert.rejects(
    listProviderVisits(client, ORGANIZATION.id),
    ProviderDataError,
  );
});

test("bounded lists explicitly report that more visits exist", async () => {
  const rows = Array.from({ length: VISIT_LIST_LIMIT + 1 }, (_, index) => ({
    ...visitRow,
    id: `66666666-6666-4666-8666-${String(index).padStart(12, "0")}`,
  }));
  const { client, requests } = fixtureClient((url) =>
    url.pathname.endsWith("/visits") ? rows : [],
  );
  const result = await listProviderVisits(client, ORGANIZATION.id);
  assert.equal(result.visits.length, VISIT_LIST_LIMIT);
  assert.equal(result.hasMore, true);
  assert.equal(
    requests[0].searchParams.get("limit"),
    String(VISIT_LIST_LIMIT + 1),
  );
});
