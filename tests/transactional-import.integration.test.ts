import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { normalizeVisit } from "../utils/epic/normalize.ts";
import { signImport } from "../utils/artifacts/import-proof.ts";

// No remote URL, .env file, application key, or clinician data is accepted.
// psql receives only ephemeral fixtures over stdin. Never echo SQL or stderr.
function session() {
  const child = spawn("docker", ["--host", process.platform === "win32"
    ? "npipe:////./pipe/dockerDesktopLinuxEngine" : "unix:///var/run/docker.sock",
    "exec", "-i", "supabase_db_jaycare", "psql", "-XqAt", "-U", "postgres", "-d", "postgres"]);
  child.stderr.resume();
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function sql(statement: string, expected = "00000") {
    child.stdin.write(statement + "\n\\echo import_done :SQLSTATE\n");
    const rows: string[] = [];
    for (;;) {
      const line = await lines.next();
      if (line.done) throw new Error("Local SQL session ended unexpectedly");
      if (line.value.startsWith("import_done ")) {
        assert.equal(line.value.slice(12), expected, "unexpected SQLSTATE in synthetic test");
        return rows.join("\n");
      }
      rows.push(line.value);
    }
  }
  return { sql, close: () => child.stdin.end("\\q\n") };
}
const literal = (value: string | number) => "'" + String(value).replaceAll("'", "''") + "'";
const key = () => randomBytes(32).toString("hex");
const pair = () => ({ lookup: key(), content: key() });

test("local Epic authorization, atomicity and independent database sessions", async t => {
  const control = session(), first = session(), second = session();
  const owner = randomUUID(), peer = randomUUID(), org = randomUUID(), other = randomUUID();
  const registration = randomUUID(), connection = randomUUID(), clientId: string = randomUUID();
  const keyId = randomUUID(), secret = randomBytes(32).toString("hex");
  const issuer = "https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4";
  const old = pair(), next = pair();
  const keys = { keyId, signing: secret, artifact: key(), demographics: key(), version: "1", ring: JSON.stringify({1:old}) };
  const fixture = { actor: owner, organization: org, connection, clientId, issuer,
    occurrenceId: randomUUID(), encounter: randomUUID(), patient: randomUUID(), status: "finished",
    snapshot: "synthetic-ciphertext", expires: 0 };
  function request(overrides: Partial<typeof fixture> = {}, ring = keys.ring) {
    const { patient, encounter, status, ...fields } = { ...fixture, expires: Math.floor(Date.now()/1000)+55, ...overrides };
    const artifact = randomUUID();
    const visit = normalizeVisit({ patient: {id:patient}, encounter: {id:encounter, status},
      reasons: [], diagnoses: [], medications: [], allergies: [], vitals: [], reports: [],
      resultObservations: [], procedures: [], plans: [], orders: [] }, new Date().toISOString());
    const args = signImport({ ...fields, artifact, visit }, { ...keys, ring });
    return { args, artifact, encounter, occurrenceId: fields.occurrenceId };
  }
  function call({args}: ReturnType<typeof request>) {
    return "select public.import_epic_artifact_v2(" + Object.entries(args).map(([name, value]) => name + " => " + literal(value)).join(",") + ");";
  }
  function policy(ring = keys.ring) {
    const versions: Record<string,{fingerprint:string}> = JSON.parse(request({},ring).args.p_payload).versions;
    return literal(JSON.stringify(Object.fromEntries(Object.entries(versions).map(([id,v])=>[id,v.fingerprint]))));
  }
  const fresh = () => ({ encounter: randomUUID(), occurrenceId: randomUUID() });
  const member = "insert into public.organization_members(organization_id,user_id,membership_role) values (" +
    [org,owner,"member"].map(literal).join(",") + ");";
  const beginUser = async (s: typeof first, actor = owner) => {
    await s.sql("begin;");
    await s.sql("set local role authenticated;");
    await s.sql("select set_config('request.jwt.claim.sub'," + literal(actor) + ",true);");
  };
  const count = () => control.sql("select count(*) from public.visit_artifacts where organization_id=" + literal(org) + ";");
  let seeded = false;
  try {
    for (const s of [control,first,second]) await s.sql("set statement_timeout='12s';");
    const firstPid = await first.sql("select pg_backend_pid();");
    const secondPid = await second.sql("select pg_backend_pid();");
    async function waiting() {
      for (let i=0; i<100; i++) {
        if (await control.sql("select " + firstPid + "=any(pg_blocking_pids(" + secondPid + "));") === "t") return;
        await delay(30);
      }
      throw new Error("Expected database lock wait was not observed");
    }
    await control.sql("begin;");
    // Send individually so an earlier fixture error cannot be masked by COMMIT.
    const setup = [
      "insert into auth.users(id) values ("+literal(owner)+"),("+literal(peer)+");",
      "insert into public.staff_profiles(user_id,first_name,last_name) values ("+literal(owner)+",'Synthetic','Provider'),("+literal(peer)+",'Synthetic','Peer');",
      "insert into public.organizations(id,name,organization_type) values ("+literal(org)+",'Burst test','clinic'),("+literal(other)+",'Other synthetic clinic','clinic');",
      member,
      "insert into public.organization_members(organization_id,user_id,membership_role) values ("+[org,peer,"admin"].map(literal).join(",")+");",
      "insert into public.ehr_app_registrations(id,vendor,environment,client_id,created_by) values ("+[registration,"epic","sandbox",clientId,owner].map(literal).join(",")+");",
      "insert into public.ehr_connections(id,organization_id,app_registration_id,display_name,fhir_base_url,status,created_by,approved_by,approved_at) values ("+[connection,org,registration,"Synthetic",issuer,"active",owner,owner].map(literal).join(",")+",now());",
      "insert into private.import_key_policy(organization_id,connection_id,fingerprints) values ("+literal(org)+","+literal(connection)+","+policy()+");",
      "select vault.create_secret("+literal(secret)+","+literal("jaycare.epic.import."+keyId)+");",
    ];
    for (const stmt of setup) await control.sql(stmt);
    await control.sql("commit;");
    seeded = true;
    await t.test("member and admin imports remain owner-private", async () => {
      for (const actor of [owner,peer]) {
        await beginUser(first,actor);
        const req = request({actor,issuer: actor === peer ? issuer + "/" : issuer});
        assert.equal(await first.sql(call(req)),req.artifact);
        assert.equal(await first.sql("select count(*) from public.visit_artifacts where organization_id="+literal(org)+";"),"1");
        await first.sql("commit;");
      }
    });
    await t.test("invalid signatures, tenants, registration and expired assertions create no row", async () => {
      const valid = request(fresh());
      const cases = [request({organization:other}),request({actor:peer}),request({clientId:"wrong"}),
        request({issuer:"https://example.invalid"}),request({expires:Math.floor(Date.now()/1000)-1}),
        ...[{p_signature:"0".repeat(64)}, {p_snapshot:"modified"}, {p_key_id:"missing"}, {p_payload:"x".repeat(65537)},
          ...Object.keys(JSON.parse(valid.args.p_payload)).map(field => ({
            p_payload: JSON.stringify({...JSON.parse(valid.args.p_payload), [field]:"modified"})
          }))].map(change => ({...valid,args:{...valid.args,...change}}))];
      for (const req of cases) {
        await beginUser(first);
        await first.sql(call(req),"P0001");
        await first.sql("rollback;");
      }
      await control.sql("update public.ehr_app_registrations set disabled_at=now() where id="+literal(registration)+";");
      await beginUser(first);
      await first.sql(call(valid),"P0001");
      await first.sql("rollback;");
      await control.sql("update public.ehr_app_registrations set disabled_at=null where id="+literal(registration)+";");
      await control.sql("insert into public.visit_artifacts(id,organization_id,connection_id,owner_id,import_key,encrypted_snapshot) values ("+
        [randomUUID(),other,connection,owner,randomUUID(),"synthetic"].map(literal).join(",")+");","23503");
      assert.equal(await count(),"2");
    });
    const targets = ["public.patients","private.patient_ehr_identities","public.visits",
      "private.visit_ehr_identities","public.visit_artifacts","private.import_occurrences"];
    const counts = () => control.sql("select "+targets.map(table =>
      "(select count(*) from "+table+" where organization_id="+literal(org)+")").join(",")+";");
    await t.test("shared canonical rows are hidden and cannot be reparented or replayed inconsistently", async () => {
      assert.equal(await counts(),"1|1|1|1|2|2");
      await beginUser(first);
      assert.equal(await first.sql("select count(*) from public.patients where organization_id="+literal(org)+";"),"0");
      assert.equal(await first.sql("select count(*) from public.visits where organization_id="+literal(org)+";"),"0");
      await first.sql("rollback;");
      for (const req of [request({patient:randomUUID(),occurrenceId:randomUUID()}),
        request({status:"changed"}),request({encounter:randomUUID()}),request({connection:randomUUID()})]) {
        await beginUser(first);
        await first.sql(call(req),"P0001");
        await first.sql("rollback;");
      }
      assert.equal(await counts(),"1|1|1|1|2|2");
    });
    await t.test("same issuer and external IDs in another tenant resolve independently", async () => {
      const source = randomUUID();
      await first.sql("begin;");
      await first.sql(member.replace(org,other));
      await first.sql("insert into public.ehr_connections(id,organization_id,app_registration_id,display_name,fhir_base_url,status,created_by,approved_by,approved_at) values ("+
        [source,other,registration,"Second synthetic",issuer+"/","active",owner,owner].map(literal).join(",")+",now());");
      await first.sql("insert into private.import_key_policy(organization_id,connection_id,fingerprints) values ("+literal(other)+","+literal(source)+","+policy()+");");
      await first.sql("set local role authenticated;");
      await first.sql("select set_config('request.jwt.claim.sub',"+literal(owner)+",true);");
      const distinct = request({organization:other,connection:source});
      assert.equal(await first.sql(call(distinct)),distinct.artifact);
      assert.equal(await first.sql("select count(distinct patient_id),count(distinct visit_id) from public.visit_artifacts where owner_id="+literal(owner)+";"),"2|2");
      await first.sql(call(request({connection:source})),"P0001");
      await first.sql("rollback;");
    });
    await t.test("rotation rejects ambiguous aliases and retires only after both owners migrate", async () => {
      const dual = JSON.stringify({1:old,2:next}), single = JSON.stringify({2:next});
      const rotate = (ring:string) => "update private.import_key_policy set fingerprints="+policy(ring)+" where connection_id="+literal(connection)+";";
      const digest = JSON.parse(request({},dual).args.p_payload).versions[2].patient;
      await first.sql("begin;");
      await first.sql(rotate(dual));
      await first.sql("savepoint aliases;");
      await first.sql("insert into private.patient_ehr_identities(organization_id,connection_id,source_fhir_base_url,patient_id,lookup_key_version,external_id_hmac) "+
        "select organization_id,connection_id,source_fhir_base_url,patient_id,2,decode("+literal(digest)+",'hex') from private.patient_ehr_identities where connection_id="+literal(connection)+";");
      await first.sql("set local role authenticated;");
      await first.sql("select set_config('request.jwt.claim.sub',"+literal(owner)+",true);");
      await first.sql(call(request({},dual)),"P0001");
      await first.sql("rollback to aliases;");
      for (const actor of [owner,peer]) {
        await first.sql("set local role authenticated;");
        await first.sql("select set_config('request.jwt.claim.sub',"+literal(actor)+",true);");
        assert.equal(await first.sql(call(request({actor},dual))),await first.sql("select id from public.visit_artifacts where organization_id="+literal(org)+";"));
        await first.sql("reset role;");
      }
      await first.sql(rotate(single));
      await first.sql("set local role authenticated;");
      await first.sql("select set_config('request.jwt.claim.sub',"+literal(owner)+",true);");
      assert.equal(await first.sql(call(request({occurrenceId:randomUUID()},single))),await first.sql("select id from public.visit_artifacts where organization_id="+literal(org)+";"));
      await first.sql("rollback;");
    });
    await t.test("simultaneous first pulls converge on one identity and workspace", async () => {
      const ids = {...fresh(),patient:randomUUID()};
      const a = request(ids), b = request({...ids,occurrenceId:randomUUID()});
      await beginUser(first);
      assert.equal(await first.sql(call(a)),a.artifact);
      await beginUser(second);
      const pending = second.sql(call(b));
      await waiting();
      await first.sql("commit;");
      assert.equal(await pending,a.artifact);
      await second.sql("commit;");
      assert.equal(await counts(),"2|2|2|2|3|4");
      assert.equal(await control.sql("select count(*) from public.visits where organization_id="+literal(org)+" and visit_date is null;"),"2");
    });
    await t.test("fault after each insert leaves no orphan, even before caller rollback", async () => {
      const before = await counts();
      for (const table of targets) {
        await first.sql("begin;");
        await first.sql("create temp sequence injected;");
        await first.sql("create function pg_temp.fail_write() returns trigger language plpgsql as $inject$ begin perform nextval('pg_temp.injected'); raise exception 'synthetic'; end $inject$;");
        await first.sql("create trigger inject after insert on "+table+" for each row execute function pg_temp.fail_write();");
        await first.sql("savepoint candidate;");
        await first.sql("set local role authenticated;");
        await first.sql("select set_config('request.jwt.claim.sub',"+literal(owner)+",true);");
        await first.sql(call(request({...fresh(),patient:randomUUID()})),"P0001");
        await first.sql("rollback to candidate;");
        assert.equal(await first.sql("select currval('pg_temp.injected');"),"1");
        assert.equal(await first.sql("select "+targets.map(target =>
          "(select count(*) from "+target+" where organization_id="+literal(org)+")").join(",")+";"),before);
        await first.sql("rollback;");
      }
      assert.equal(await counts(),before);
    });
    for (const kind of ["membership","connection"]) {
      const revoke = kind==="membership" ? "delete from public.organization_members where organization_id="+literal(org)+" and user_id="+literal(owner)+";"
        : "update public.ehr_connections set status='disabled',disabled_by="+literal(owner)+",disabled_at=now() where id="+literal(connection)+";";
      const restore = kind==="membership" ? member : "update public.ehr_connections set status='active',disabled_at=null,disabled_by=null where id="+literal(connection)+";";
      await t.test(kind+" revokes first: waiting import fails even on replay", async () => {
        const before=await count();
        await first.sql("begin;");
        await first.sql(revoke);
        await beginUser(second);
        const pending = second.sql(call(request()),"P0001");
        await waiting();
        await first.sql("commit;");
        await pending;
        await second.sql("rollback;");
        await beginUser(second);
        await second.sql(call(request(fresh())),"P0001");
        await second.sql("rollback;");
        assert.equal(await count(),before);
        await control.sql(restore);
      });
      await t.test(kind+" revokes second: import commits first and subsequent reads are denied", async () => {
        await beginUser(first);
        const req=request(fresh());
        assert.equal(await first.sql(call(req)),req.artifact);
        const pending=second.sql(revoke);
        await waiting();
        await first.sql("commit;");
        await pending;
        await beginUser(first);
        assert.equal(await first.sql("select count(*) from public.visit_artifacts where id="+literal(req.artifact)+";"),"0");
        await first.sql("rollback;");
        await control.sql(restore);
      });
    }
    await t.test("concurrent duplicates return the winner and preserve its ciphertext and two revisions", async () => {
      const a=request(fresh()), b=request({encounter:a.encounter,occurrenceId:a.occurrenceId,snapshot:"losing-synthetic-snapshot"});
      await beginUser(first);
      await first.sql(call(a));
      await beginUser(second);
      const pending=second.sql(call(b));
      await waiting();
      await first.sql("commit;");
      assert.equal(await pending,a.artifact);
      await second.sql("commit;");
      for (const revision of [0,1]) await control.sql("select public.save_artifact_summary("+literal(a.artifact)+","+literal(owner)+","+revision+",'synthetic-summary',"+(revision===1)+");");
      await beginUser(first);
      assert.equal(await first.sql(call(b)),a.artifact);
      await first.sql("commit;");
      const refresh = request({encounter:a.encounter,occurrenceId:randomUUID()});
      const changed = request({encounter:a.encounter,occurrenceId:randomUUID(),status:"corrected",snapshot:"changed-evidence"});
      const reverted = request({encounter:a.encounter,occurrenceId:randomUUID()});
      await beginUser(first);
      assert.equal(await first.sql(call(refresh)),a.artifact);
      assert.equal(await first.sql(call(changed)),changed.artifact);
      assert.equal(await first.sql(call(refresh)),a.artifact);
      assert.equal(await first.sql(call(reverted)),reverted.artifact);
      assert.equal(await first.sql(call(changed)),changed.artifact);
      await first.sql("commit;");
      assert.equal(await control.sql("select count(*) from public.visit_artifacts where id in ("+
        [changed.artifact,reverted.artifact].map(literal).join(",")+") and revision=0 and approved_at is null and encrypted_summary is null;"),"2");
      assert.equal(await control.sql("select count(*) from public.summaries where organization_id="+literal(org)+";"),"0");
      assert.equal(await control.sql("select encrypted_snapshot,revision,approved_at is not null from public.visit_artifacts where id="+literal(a.artifact)+";"),"synthetic-ciphertext|2|t");
      assert.equal(await control.sql("select count(*) from public.artifact_summary_history where artifact_id="+literal(a.artifact)+";"),"2");
    });
    await t.test("proof expiring during a lock wait rolls back the candidate", async () => {
      const before=await count();
      await first.sql("begin;");
      await first.sql("select id from public.ehr_connections where id="+literal(connection)+" for update;");
      await beginUser(second);
      const expiry=Math.floor(Date.now()/1000)+4;
      const pending=second.sql(call(request({...fresh(),expires:expiry})),"P0001");
      await waiting();
      await delay(Math.max(0,expiry*1000-Date.now())+250);
      await first.sql("commit;");
      await pending;
      await second.sql("rollback;");
      assert.equal(await count(),before);
    });
    await t.test("failed transaction rolls back a successful insert", async () => {
      const before=await count();
      await beginUser(first);
      await first.sql(call(request(fresh())));
      await first.sql("select 1/0;","22012");
      await first.sql("rollback;");
      assert.equal(await count(),before);
    });
    await t.test("overlap upgrades matched digests, rejects stale or wrong keys and prevents premature retirement", async () => {
      const dual = JSON.stringify({1:old,2:next}), single = JSON.stringify({2:next});
      const change = (ring:string) => "update private.import_key_policy set fingerprints="+policy(ring)+" where connection_id="+literal(connection)+";";
      const before = await counts();
      await control.sql(change(single),"P0001");
      await control.sql(change(dual));
      for (const ring of [keys.ring,single,JSON.stringify({1:pair(),2:next})]) {
        await beginUser(first);
        await first.sql(call(request({},ring)),"P0001");
        await first.sql("rollback;");
      }
      await beginUser(first);
      const winner = await first.sql(call(request({},dual)));
      assert.equal(await first.sql(call(request({occurrenceId:randomUUID()},dual))),winner);
      await first.sql("commit;");
      assert.equal(await control.sql("select count(*) from private.import_occurrences where organization_id="+literal(org)+" and content_key_version=2;"),"2");
      assert.equal((await counts()).split("|").slice(0,5).join("|"),before.split("|").slice(0,5).join("|"));
      await control.sql(change(single),"P0001");
    });
    await t.test("rollback disables new imports without losing linked evidence or history", async () => {
      await first.sql("begin;");
      await first.sql("revoke execute on function public.import_epic_artifact_v2(text,text,text,text) from authenticated;");
      await first.sql("set local role authenticated;");
      await first.sql("select set_config('request.jwt.claim.sub',"+literal(owner)+",true);");
      assert.equal(await first.sql("select count(*) from public.visit_artifacts where organization_id="+literal(org)+" and visit_id is not null and revision=2;"),"1");
      await first.sql(call(request()),"42501");
      await first.sql("rollback;");
    });
  } finally {
    first.close(); second.close();
    try {
      if (seeded) {
        await control.sql("begin;");
        for (const stmt of [
          "delete from public.artifact_summary_history where artifact_id in (select id from public.visit_artifacts where organization_id="+literal(org)+");",
          "delete from private.import_occurrences where organization_id="+literal(org)+";",
          "delete from public.visit_artifacts where organization_id="+literal(org)+";",
          ...["private.visit_ehr_identities","private.patient_ehr_identities","public.visits","public.patients","private.import_key_policy"]
            .map(table=>"delete from "+table+" where organization_id="+literal(org)+";"),
          "delete from public.ehr_connections where id="+literal(connection)+";",
          "delete from public.ehr_app_registrations where id="+literal(registration)+";",
          "delete from public.organization_members where organization_id="+literal(org)+";",
          "delete from public.organizations where id in ("+[org,other].map(literal).join(",")+");",
          "delete from public.staff_profiles where user_id in ("+[owner,peer].map(literal).join(",")+");",
          "delete from auth.users where id in ("+[owner,peer].map(literal).join(",")+");",
          "delete from vault.secrets where name="+literal("jaycare.epic.import."+keyId)+";",
        ]) await control.sql(stmt);
        await control.sql("commit;");
      }
    } finally { control.close(); }
  }
});
