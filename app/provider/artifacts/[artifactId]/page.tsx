import { notFound } from "next/navigation";
import { getArtifact } from "@/utils/artifacts/server";
import Workspace from "@/components/summary/Workspace";
export const maxDuration = 90;
export default async function ArtifactPage({ params }: { params: Promise<{ artifactId: string }> }) {
  const { artifactId } = await params;
  const artifact = await getArtifact(artifactId).catch(() => null);
  if (!artifact) notFound();
  return <Workspace id={artifact.id} visit={artifact.visit} initialSummary={artifact.summary} initialRevision={artifact.revision} initialApprovedAt={artifact.approvedAt} />;
}
