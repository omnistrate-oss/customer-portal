"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";

import ExtensionGuide from "./ExtensionGuide";
import VectorIndexActions from "./VectorIndexActions";

const VectorSearchTab: FC<ConsoleExtraTabProps> = (props) => {
  const { service, connection } = props;

  return (
    <ExtensionGuide
      service={service}
      title="Vector search"
      intro="pgvector stores embeddings in a vector column and finds the nearest neighbours of a query vector. Use it for semantic search, recommendations and retrieval-augmented generation."
      extensions={["vector"]}
      connection={connection}
      testId="console-extension-tab-vector"
      sections={[
        {
          title: "Store embeddings",
          snippets: [
            {
              label: "Create a table with a vector column",
              code: `CREATE TABLE documents (
  id bigserial PRIMARY KEY,
  content text NOT NULL,
  embedding vector(3)
);

INSERT INTO documents (content, embedding) VALUES
  ('apples', '[1, 2, 3]'),
  ('oranges', '[4, 5, 6]'),
  ('bananas', '[1, 1, 2]');`,
              note: "Use the dimension count of your embedding model, for example vector(1536).",
            },
          ],
        },
        {
          title: "Index for approximate nearest-neighbour search",
          description:
            "HNSW gives the best speed and recall and can be built on an empty table. IVFFlat builds faster and uses less memory, but build it after the table has data.",
          snippets: [
            {
              label: "HNSW index with cosine distance",
              code: `CREATE INDEX documents_embedding_hnsw_idx
  ON documents USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);`,
            },
            {
              label: "IVFFlat index with L2 distance",
              code: `CREATE INDEX documents_embedding_ivfflat_idx
  ON documents USING ivfflat (embedding vector_l2_ops)
  WITH (lists = 100);`,
              note: "A good starting point for lists is rows / 1000 up to one million rows.",
            },
          ],
        },
        {
          title: "Query nearest neighbours",
          snippets: [
            {
              label: "L2 distance (<->)",
              code: "SELECT id, content FROM documents ORDER BY embedding <-> '[3, 1, 2]' LIMIT 5;",
            },
            {
              label: "Cosine distance (<=>)",
              code: `SELECT id, content, 1 - (embedding <=> '[3, 1, 2]') AS cosine_similarity
FROM documents
ORDER BY embedding <=> '[3, 1, 2]'
LIMIT 5;`,
            },
            {
              label: "Negative inner product (<#>)",
              code: "SELECT id, content, (embedding <#> '[3, 1, 2]') * -1 AS inner_product FROM documents ORDER BY embedding <#> '[3, 1, 2]' LIMIT 5;",
            },
            {
              label: "Trade speed for recall in this session",
              code: "SET hnsw.ef_search = 100;  -- HNSW, default 40\nSET ivfflat.probes = 10;   -- IVFFlat, default 1",
            },
          ],
        },
      ]}
    >
      <VectorIndexActions {...props} />
    </ExtensionGuide>
  );
};

export default VectorSearchTab;
