import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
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
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

test("local Epic authorization, atomicity and independent database sessions", async t => {
  const control = session(), first = session(), second = session();
  const owner = randomUUID(), peer = randomUUID(), org = randomUUID(), other = randomUUID();
  const registration = randomUUID(), connection = randomUUID(), clientId: string = randomUUID();
  const keyId = randomUUID(), secret = randomBytes(32).toString("hex");
  const issuer = "https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4";
  const fixture = { actor: owner, organization: org, connection, artifact: randomUUID(), clientId, issuer,
    importKey: hash(randomUUID()), snapshot: "synthetic-ciphertext", expires: 0 };
  const request = (overrides: Partial<typeof fixture> = {}) => signImport({ ...fixture,
    artifact: randomUUID(), expires: Math.floor(Date.now()/1000) + 55, ...overrides }, keyId, secret);
  function call(args: ReturnType<typeof request>) {
    return "select public.import_epic_artifact(" + Object.entries(args).map(([name, value]) => name + " => " + literal(value)).join(",") + ");";
  }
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
      "select vault.create_secret("+literal(secret)+","+literal("jaycare.epic.import."+keyId)+");",
    ];
    for (const stmt of setup) await control.sql(stmt);
    await control.sql("commit;");
    seeded = true;
    await t.test("member and admin imports remain owner-private", async () => {
      for (const actor of [owner,peer]) {
        await beginUser(first,actor);
        const req = request({actor,issuer: actor === peer ? issuer + "/" : issuer});
        assert.equal(await first.sql(call(req)),req.p_artifact);
        assert.equal(await first.sql("select count(*) from public.visit_artifacts where organization_id="+literal(org)+";"),"1");
        await first.sql("commit;");
      }
    });
    await t.test("invalid signatures, tenants, registration and expired assertions create no row", async () => {
      const valid = request({importKey:hash(randomUUID())});
      const cases = [request({organization:other}),request({actor:peer}),request({clientId:"wrong"}),
        request({issuer:"https://example.invalid"}),request({expires:Math.floor(Date.now()/1000)-1}),
        {...valid,p_signature:"0".repeat(64)},{...valid,p_snapshot:"modified"},{...valid,p_artifact:randomUUID()},
        {...valid,p_key_id:"missing"},{...valid,p_import_key:hash("changed")},{...valid,p_client:"x".repeat(1025)}];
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
        [randomUUID(),other,connection,owner,hash(randomUUID()),"synthetic"].map(literal).join(",")+");","23503");
      assert.equal(await count(),"2");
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
        await second.sql(call(request({importKey:hash(randomUUID())})),"P0001");
        await second.sql("rollback;");
        assert.equal(await count(),before);
        await control.sql(restore);
      });
      await t.test(kind+" revokes second: import commits first and subsequent reads are denied", async () => {
        await beginUser(first);
        const req=request({importKey:hash(randomUUID())});
        assert.equal(await first.sql(call(req)),req.p_artifact);
        const pending=second.sql(revoke);
        await waiting();
        await first.sql("commit;");
        await pending;
        await beginUser(first);
        assert.equal(await first.sql("select count(*) from public.visit_artifacts where id="+literal(req.p_artifact)+";"),"0");
        await first.sql("rollback;");
        await control.sql(restore);
      });
    }
    await t.test("concurrent duplicates return the winner and preserve its ciphertext and two revisions", async () => {
      const a=request({importKey:hash(randomUUID())}), b=request({importKey:a.p_import_key,snapshot:"losing-synthetic-snapshot"});
      await beginUser(first);
      await first.sql(call(a));
      await beginUser(second);
      const pending=second.sql(call(b));
      await waiting();
      await first.sql("commit;");
      assert.equal(await pending,a.p_artifact);
      await second.sql("commit;");
      for (const revision of [0,1]) await control.sql("select public.save_artifact_summary("+literal(a.p_artifact)+","+literal(owner)+","+revision+",'synthetic-summary',"+(revision===1)+");");
      await beginUser(first);
      assert.equal(await first.sql(call(b)),a.p_artifact);
      await first.sql("commit;");
      assert.equal(await control.sql("select encrypted_snapshot,revision,approved_at is not null from public.visit_artifacts where id="+literal(a.p_artifact)+";"),"synthetic-ciphertext|2|t");
      assert.equal(await control.sql("select count(*) from public.artifact_summary_history where artifact_id="+literal(a.p_artifact)+";"),"2");
    });
    await t.test("proof expiring during a lock wait rolls back the candidate", async () => {
      const before=await count();
      await first.sql("begin;");
      await first.sql("select id from public.ehr_connections where id="+literal(connection)+" for update;");
      await beginUser(second);
      const expiry=Math.floor(Date.now()/1000)+4;
      const pending=second.sql(call(request({importKey:hash(randomUUID()),expires:expiry})),"P0001");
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
      await first.sql(call(request({importKey:hash(randomUUID())})));
      await first.sql("select 1/0;","22012");
      await first.sql("rollback;");
      assert.equal(await count(),before);
    });
  } finally {
    first.close(); second.close();
    try {
      if (seeded) {
        await control.sql("begin;");
        for (const stmt of [
          "delete from public.artifact_summary_history where artifact_id in (select id from public.visit_artifacts where organization_id="+literal(org)+");",
          "delete from public.visit_artifacts where organization_id="+literal(org)+";",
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
