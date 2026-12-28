import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireEpicAccess } from "@/utils/epic/access";
import { EpicError } from "@/utils/epic/smart";
import { SESSION_COOKIE } from "@/utils/epic/visit-service";
import { importArtifact } from "@/utils/artifacts/server";
export const maxDuration = 90;
async function saveImport() {
  "use server";
  let id: string;
  try {
    id = await importArtifact((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  } catch { redirect("/ehr/import?error=1"); }
  redirect(`/provider/artifacts/${id}`);
}
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  try {
    await requireEpicAccess();
  } catch (error) {
    if (error instanceof EpicError && error.status === 401) redirect("/login");
    throw error;
  }
  return <main className="auth-wrap"><section className="auth-card"><h1>Import your Epic visit</h1>
    <p>Save this encounter as a private visit artifact and open the summary workspace.</p>
    {(await searchParams).error && <p role="alert">Import unavailable. Check encounter context and configuration, or relaunch from Epic.</p>}
    <form action={saveImport}><button className="btn btn-primary" type="submit">Import visit and open summary</button></form>
    <p><Link href="/provider/artifacts">My imported visits</Link></p>
  </section></main>;
}
