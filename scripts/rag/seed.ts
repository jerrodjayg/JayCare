// Ingests the synthetic fixture: chunks, embeds, and stores vectors.
//
//   npm run rag:seed
//
// Prerequisites: `supabase start` and `supabase db reset` (which loads
// supabase/seed.sql). Safe to re-run — ingestion replaces the current model's
// chunks for each source rather than appending.
//
// Everything below runs through an ordinary signed-in staff session, so the
// tenant boundary is exercised rather than bypassed.

import { ingestOrganizationSource, ingestVisit } from "../../utils/rag/ingest.ts";
import { getEmbeddingProvider } from "../../utils/rag/embeddings.ts";
import { signInAs } from "./client.ts";
import {
  ORGANIZATION_A,
  ORGANIZATION_B,
  ORG_SOURCE_CONTACT_A,
  ORG_SOURCE_CONTACT_B,
  ORG_SOURCE_EDUCATION_A,
  ORG_SOURCE_PARKING_A,
  PATIENT_A,
  PATIENT_B,
  STAFF_A_EMAIL,
  STAFF_B_EMAIL,
  STAFF_PASSWORD,
  VISIT_A1,
  VISIT_A2,
  VISIT_B1,
} from "./fixtures.ts";

const main = async (): Promise<void> => {
  const provider = getEmbeddingProvider();
  console.log(`Embedding model: ${provider.modelId} (${provider.dimensions} dimensions)`);
  console.log("First run downloads the model; later runs are cached.\n");

  const staffA = await signInAs(STAFF_A_EMAIL, STAFF_PASSWORD);

  console.log("Organization A — visit under test");
  for (const result of await ingestVisit(staffA, {
    organizationId: ORGANIZATION_A,
    patientId: PATIENT_A,
    visitId: VISIT_A1,
  })) {
    console.log(`  source ${result.sourceId}: ${result.chunksStored} chunks`);
  }

  console.log("Organization A — the patient's other visit (isolation control)");
  for (const result of await ingestVisit(staffA, {
    organizationId: ORGANIZATION_A,
    patientId: PATIENT_A,
    visitId: VISIT_A2,
  })) {
    console.log(`  source ${result.sourceId}: ${result.chunksStored} chunks`);
  }

  console.log("Organization A — knowledge base");
  // The parking document is ingested despite being unapproved: approval gates
  // retrieval, not indexing, so approving it later needs no re-embedding.
  for (const sourceId of [
    ORG_SOURCE_CONTACT_A,
    ORG_SOURCE_EDUCATION_A,
    ORG_SOURCE_PARKING_A,
  ]) {
    const result = await ingestOrganizationSource(staffA, ORGANIZATION_A, sourceId);
    console.log(`  source ${result.sourceId}: ${result.chunksStored} chunks`);
  }

  const staffB = await signInAs(STAFF_B_EMAIL, STAFF_PASSWORD);

  console.log("Organization B (cross-tenant control)");
  for (const result of await ingestVisit(staffB, {
    organizationId: ORGANIZATION_B,
    patientId: PATIENT_B,
    visitId: VISIT_B1,
  })) {
    console.log(`  source ${result.sourceId}: ${result.chunksStored} chunks`);
  }
  const contactB = await ingestOrganizationSource(
    staffB,
    ORGANIZATION_B,
    ORG_SOURCE_CONTACT_B,
  );
  console.log(`  source ${contactB.sourceId}: ${contactB.chunksStored} chunks`);

  console.log("\nIngestion complete. Run `npm run rag:evaluate` next.");
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Ingestion failed.");
  process.exitCode = 1;
});
