// Explicitly invoked against the existing LOCAL synthetic seed. signInAs()
// refuses non-loopback Supabase URLs. These tests read records without changing
// fixtures, credentials, memberships, or policies.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signInAs } from "../scripts/rag/client.ts";
import {
  getProviderVisit,
  listProviderOrganizations,
  listProviderVisits,
} from "../utils/provider/queries.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const VISIT_A1 = "66666666-6666-4666-8666-666666666666";
const VISIT_A2 = "77777777-7777-4777-8777-777777777777";
const VISIT_B = "99999999-9999-4999-8999-999999999999";
let staffA: SupabaseClient;
let staffB: SupabaseClient;

before(async () => {
  [staffA, staffB] = await Promise.all([
    signInAs("rag-staff-a@jaycare.test.invalid", "jaycare-local-dev"),
    signInAs("rag-staff-b@jaycare.test.invalid", "jaycare-local-dev"),
  ]);
});

after(async () => {
  await Promise.all([
    staffA?.auth.signOut({ scope: "local" }),
    staffB?.auth.signOut({ scope: "local" }),
  ]);
});

test("each fixture staff member resolves only their own clinic", async () => {
  const orgsA = await listProviderOrganizations(
    staffA,
    "33333333-3333-4333-8333-333333333333",
  );
  const orgsB = await listProviderOrganizations(
    staffB,
    "44444444-4444-4444-8444-444444444444",
  );
  assert.deepEqual(
    orgsA.map((org) => org.id),
    [A],
  );
  assert.deepEqual(
    orgsB.map((org) => org.id),
    [B],
  );
});

test("dashboard lists are scoped and newest first with accurate draft status", async () => {
  const listA = await listProviderVisits(staffA, A);
  const listB = await listProviderVisits(staffB, B);
  assert.deepEqual(
    listA.visits.map((visit) => visit.id),
    [VISIT_A1, VISIT_A2],
  );
  assert.deepEqual(
    listA.visits.map((visit) => visit.summaryStatus),
    ["draft", "not_started"],
  );
  assert.deepEqual(
    listB.visits.map((visit) => visit.id),
    [VISIT_B],
  );
});

test("database RLS denies lists for another clinic", async () => {
  assert.deepEqual((await listProviderVisits(staffA, B)).visits, []);
  assert.deepEqual((await listProviderVisits(staffB, A)).visits, []);
});

test("repeated visits for one patient keep notes and summaries separate", async () => {
  const organizations = [{ id: A, name: "Synthetic clinic A" }];
  const first = await getProviderVisit(staffA, organizations, VISIT_A1);
  const second = await getProviderVisit(staffA, organizations, VISIT_A2);
  assert.ok(first && second);
  assert.equal(first.sources.length, 2);
  assert.match(
    first.sources.map((source) => source.text).join(" "),
    /amoxicillin/i,
  );
  assert.doesNotMatch(
    first.sources.map((source) => source.text).join(" "),
    /lisinopril/i,
  );
  assert.match(
    second.sources.map((source) => source.text).join(" "),
    /lisinopril/i,
  );
  assert.doesNotMatch(
    second.sources.map((source) => source.text).join(" "),
    /amoxicillin/i,
  );
  assert.ok(first.summary);
  assert.equal(second.summary, null);
});

test("another clinic's visit stays inaccessible even with a forged membership argument", async () => {
  assert.equal(
    await getProviderVisit(staffA, [{ id: A, name: "A" }], VISIT_B),
    null,
  );
  assert.equal(
    await getProviderVisit(staffA, [{ id: B, name: "B" }], VISIT_B),
    null,
  );
  assert.equal(
    await getProviderVisit(staffB, [{ id: A, name: "A" }], VISIT_A1),
    null,
  );
});

test("invalid, nonexistent, and no-membership detail requests return no record", async () => {
  assert.equal(
    await getProviderVisit(staffA, [{ id: A, name: "A" }], "invalid"),
    null,
  );
  assert.equal(
    await getProviderVisit(
      staffA,
      [{ id: A, name: "A" }],
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    ),
    null,
  );
  assert.equal(await getProviderVisit(staffA, [], VISIT_A1), null);
});
