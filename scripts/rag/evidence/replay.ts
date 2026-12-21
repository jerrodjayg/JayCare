// Replay only the two vector RPCs in memory. Real BGE embeddings and the
// application's query validation, ranking, packing and floor run unchanged.
import { chunkSourceText } from "../../../utils/rag/chunking.ts";
import { getEmbeddingProvider } from "../../../utils/rag/embeddings.ts";
import type { RagClient, VisitScope } from "../../../utils/rag/ingest.ts";
import type { Scenario } from "./cases.ts";

export function localProvider() {
  if ((process.env.RAG_EMBEDDING_PROVIDER ?? "local") !== "local") {
    throw new Error("This evaluation only uses local BGE embeddings.");
  }
  return getEmbeddingProvider();
}

const visitNotes = [
  "Intake form reviewed at check-in. The reason for this visit was recorded in the visit summary.",
  "Medication reconciliation completed. Prescription and dose questions require clinician review.",
  "Test coordination note. Scheduling and test result questions are handled separately.",
  "The referral coordinator can help with referral questions. No referral appointment was booked at check-in.",
  "Follow-up appointment reminder. Review the visit plan before arriving for your return appointment.",
  "Appointment preparation checklist. Remember to check the instructions about what to bring.",
  "Office location and directions are available from the front desk for scheduled visits.",
];
const clinic = [
  "Clinic scheduling staff can help with general follow-up appointment changes.",
  "Insurance coverage and parking arrangements vary by office. Check with the clinic.",
];

export function cosine(left: number[], right: number[]) {
  if (left.length !== right.length || !left.length) throw new Error("Invalid vector dimensions.");
  const dot = left.reduce((sum, value, i) => sum + value * right[i], 0);
  const similarity = dot / (Math.hypot(...left) * Math.hypot(...right));
  if (!Number.isFinite(similarity)) throw new Error("Invalid vector.");
  return similarity;
}

export async function buildReplay() {
  const provider = localProvider();
  const background = [...visitNotes, ...clinic];
  const vectors = await provider.embedDocuments(background);

  return async (scenario: Scenario, index: number) => {
    const scope: VisitScope = {
      organizationId: "11111111-1111-4111-8111-111111111111",
      patientId: "22222222-2222-4222-8222-222222222222",
      visitId: `33333333-3333-4333-8333-${String(index + 1).padStart(12, "0")}`,
    };
    const summary = chunkSourceText(scenario.summary.join("\n"));
    const summaryVectors = await provider.embedDocuments(summary.map((chunk) => chunk.content));
    const summaryId = `${scenario.id}-summary`;
    const visitRows = [
      ...summary.map((chunk, i) => ({
        chunk_id: `${summaryId}-${i}`,
        visit_source_id: summaryId,
        source_type: "visit_summary",
        content: chunk.content,
        chunk_index: i,
        vector: summaryVectors[i],
      })),
      ...visitNotes.map((content, i) => ({
        chunk_id: `${scenario.id}-note-${i}`,
        visit_source_id: `${scenario.id}-note-${i}`,
        source_type: "visit_note",
        content,
        chunk_index: 0,
        vector: vectors[i],
      })),
    ];
    const organizationRows = clinic.map((content, i) => ({
      chunk_id: `clinic-${i}`,
      organization_source_id: `clinic-${i}`,
      source_type: "policy",
      title: "Clinic information",
      content,
      chunk_index: 0,
      vector: vectors[i + visitNotes.length],
    }));

    // This client has no network transport or access to any other scenario.
    const client = {
      async rpc(name: string, args: Record<string, unknown>) {
        const visit = name === "match_document_chunks";
        if (
          (!visit && name !== "match_organization_chunks") ||
          args.p_organization_id !== scope.organizationId ||
          (visit && (args.p_patient_id !== scope.patientId || args.p_visit_id !== scope.visitId)) ||
          args.p_embedding_model !== provider.modelId
        ) {
          throw new Error("Unexpected retrieval scope.");
        }
        const query = JSON.parse(String(args.p_query_embedding)) as number[];
        const data = (visit ? visitRows : organizationRows)
          .map(({ vector, ...row }) => ({ ...row, similarity: cosine(vector, query) }))
          .filter((row) => row.similarity >= Number(args.p_min_similarity))
          .sort((a, b) => b.similarity - a.similarity)
          .slice(0, Math.min(50, Math.max(1, Number(args.p_match_count))));
        return { data, error: null };
      },
    } as unknown as RagClient;
    return { client, scope, provider, summaryId };
  };
}
