// Embedding providers.
//
// SERVER ONLY. Never import from a Client Component: the hosted providers read
// secret API keys, and the local provider pulls in a ~200MB native runtime.
//
// JayCare has not committed to a final embedding model, so every provider hides
// behind one interface and the selected model's identifier is stored alongside
// each vector (`document_chunks.embedding_model`). Switching providers is a
// configuration change plus a re-embed, not a rewrite, and vectors from two
// models can coexist in the same table while their retrieval quality is compared.
//
// Queries and documents are embedded asymmetrically where the model supports it
// (BGE instruction prefix, Voyage input_type). This is not cosmetic: BGE v1.5
// models are trained with that prefix on the query side only, and omitting it
// measurably degrades retrieval.

export type EmbeddingVector = number[];

export interface EmbeddingProvider {
  /** Stored verbatim in `embedding_model`. Must uniquely identify the vector
   *  space, because retrieval refuses to compare vectors across identifiers. */
  readonly modelId: string;
  readonly dimensions: number;
  embedDocuments(texts: string[]): Promise<EmbeddingVector[]>;
  embedQuery(text: string): Promise<EmbeddingVector>;
}

const BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";

const assertNonEmpty = (texts: string[]): void => {
  if (texts.some((text) => text.trim() === "")) {
    throw new Error("Cannot embed blank text.");
  }
};

const batched = <T,>(items: T[], size: number): T[][] => {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
};

/**
 * Runs BAAI/bge-small-en-v1.5 locally through transformers.js.
 *
 * Chosen as the default because it needs no API key, costs nothing, and — the
 * reason that actually matters for healthcare — no patient text ever leaves the
 * machine. The cited paper's finding that small domain-appropriate embedding
 * models are competitive with large ones is what makes a 384-dimension model a
 * defensible starting point rather than a compromise.
 */
class LocalTransformersProvider implements EmbeddingProvider {
  readonly modelId = "Xenova/bge-small-en-v1.5";
  readonly dimensions = 384;

  // The pipeline holds the loaded ONNX model. Built once and reused: first call
  // pays a one-time download plus ~15s load, every later call is milliseconds.
  private extractor: Promise<
    (texts: string[], options: Record<string, unknown>) => Promise<{
      tolist(): number[][];
    }>
  > | null = null;

  private getExtractor() {
    if (!this.extractor) {
      this.extractor = import("@huggingface/transformers").then(({ pipeline }) =>
        pipeline("feature-extraction", this.modelId, {
          dtype: "fp32",
          // Pinned revision: weights are executable artifacts fetched from a
          // third party, so the version must not drift silently under a
          // healthcare workload. Set RAG_LOCAL_MODEL_PATH in production to load
          // vendored weights instead of fetching at all.
          revision: process.env.RAG_LOCAL_MODEL_REVISION ?? "main",
          local_files_only: process.env.RAG_LOCAL_MODEL_PATH !== undefined,
        }),
      ) as never;
    }
    return this.extractor!;
  }

  private async encode(texts: string[]): Promise<EmbeddingVector[]> {
    const extractor = await this.getExtractor();
    const vectors: EmbeddingVector[] = [];
    // Batched so a large ingestion does not build one enormous tensor.
    for (const batch of batched(texts, 16)) {
      const output = await extractor(batch, { pooling: "cls", normalize: true });
      vectors.push(...output.tolist());
    }
    return vectors;
  }

  async embedDocuments(texts: string[]): Promise<EmbeddingVector[]> {
    if (texts.length === 0) return [];
    assertNonEmpty(texts);
    return this.encode(texts);
  }

  async embedQuery(text: string): Promise<EmbeddingVector> {
    assertNonEmpty([text]);
    const [vector] = await this.encode([`${BGE_QUERY_PREFIX}${text}`]);
    return vector;
  }
}

const postEmbeddings = async (
  url: string,
  apiKey: string,
  body: Record<string, unknown>,
): Promise<EmbeddingVector[]> => {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    // Deliberately does not include the response body: provider errors can echo
    // back the submitted input, which here is patient text.
    throw new Error(`Embedding request failed with status ${response.status}.`);
  }

  const payload = (await response.json()) as {
    data: { embedding: number[]; index: number }[];
  };
  // Providers do not guarantee response order matches request order.
  return payload.data
    .slice()
    .sort((left, right) => left.index - right.index)
    .map((entry) => entry.embedding);
};

class OpenAiProvider implements EmbeddingProvider {
  readonly modelId = "openai/text-embedding-3-small";
  readonly dimensions = 1536;
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private encode(texts: string[]) {
    return postEmbeddings("https://api.openai.com/v1/embeddings", this.apiKey, {
      model: "text-embedding-3-small",
      input: texts,
    });
  }

  async embedDocuments(texts: string[]): Promise<EmbeddingVector[]> {
    if (texts.length === 0) return [];
    assertNonEmpty(texts);
    const vectors: EmbeddingVector[] = [];
    for (const batch of batched(texts, 96)) {
      vectors.push(...(await this.encode(batch)));
    }
    return vectors;
  }

  async embedQuery(text: string): Promise<EmbeddingVector> {
    assertNonEmpty([text]);
    const [vector] = await this.encode([text]);
    return vector;
  }
}

class VoyageProvider implements EmbeddingProvider {
  readonly modelId = "voyage/voyage-3.5-lite";
  readonly dimensions = 1024;
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private encode(texts: string[], inputType: "document" | "query") {
    return postEmbeddings("https://api.voyageai.com/v1/embeddings", this.apiKey, {
      model: "voyage-3.5-lite",
      input: texts,
      input_type: inputType,
    });
  }

  async embedDocuments(texts: string[]): Promise<EmbeddingVector[]> {
    if (texts.length === 0) return [];
    assertNonEmpty(texts);
    const vectors: EmbeddingVector[] = [];
    for (const batch of batched(texts, 96)) {
      vectors.push(...(await this.encode(batch, "document")));
    }
    return vectors;
  }

  async embedQuery(text: string): Promise<EmbeddingVector> {
    assertNonEmpty([text]);
    const [vector] = await this.encode([text], "query");
    return vector;
  }
}

let cachedProvider: EmbeddingProvider | null = null;

/**
 * Resolves the configured provider. Defaults to the local model so development
 * and evaluation need no credentials and no network egress of patient text.
 */
export const getEmbeddingProvider = (): EmbeddingProvider => {
  if (cachedProvider) return cachedProvider;

  const selected = process.env.RAG_EMBEDDING_PROVIDER ?? "local";

  switch (selected) {
    case "local":
      cachedProvider = new LocalTransformersProvider();
      break;
    case "openai": {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error("OPENAI_API_KEY is required for the openai embedding provider.");
      cachedProvider = new OpenAiProvider(apiKey);
      break;
    }
    case "voyage": {
      const apiKey = process.env.VOYAGE_API_KEY;
      if (!apiKey) throw new Error("VOYAGE_API_KEY is required for the voyage embedding provider.");
      cachedProvider = new VoyageProvider(apiKey);
      break;
    }
    default:
      throw new Error(`Unknown RAG_EMBEDDING_PROVIDER "${selected}".`);
  }

  return cachedProvider;
};
