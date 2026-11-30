"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";
import { getResultParams } from "../../utils";

import ExtensionGuide, { GuideSection } from "./ExtensionGuide";

const TextSearchTab: FC<ConsoleExtraTabProps> = ({ service, instance, connection }) => {
  const params = getResultParams(instance);
  const hasUnaccent = params.extUnaccent === "present";
  const hasFuzzy = params.extFuzzystrmatch === "present";

  const sections: GuideSection[] = [
    {
      title: "Index text for similarity search",
      description: "A GIN trigram index speeds up similarity, LIKE and ILIKE queries on a text column.",
      snippets: [
        {
          label: "Create a table and a trigram index",
          code: `CREATE TABLE articles (
  id bigserial PRIMARY KEY,
  title text NOT NULL
);

CREATE INDEX articles_title_trgm_idx ON articles USING gin (title gin_trgm_ops);`,
        },
      ],
    },
    {
      title: "Query by similarity",
      snippets: [
        {
          label: "Rank rows by similarity() and filter with the % operator",
          code: `SELECT title, similarity(title, 'postgras replication') AS score
FROM articles
WHERE title % 'postgras replication'
ORDER BY score DESC
LIMIT 10;`,
          note: "The % operator matches when similarity is above pg_trgm.similarity_threshold (0.3 by default).",
        },
        {
          label: "Change the match threshold for this session",
          code: "SET pg_trgm.similarity_threshold = 0.4;",
        },
        {
          label: "Speed up substring searches with the same index",
          code: "SELECT title FROM articles WHERE title ILIKE '%replica%';",
        },
      ],
    },
  ];

  if (hasUnaccent) {
    sections.push({
      title: "Ignore accents with unaccent",
      snippets: [
        { label: "Remove accents from a string", code: "SELECT unaccent('Crème brûlée à la carte');" },
        {
          label: "Match regardless of accents",
          code: `SELECT title
FROM articles
WHERE unaccent(title) % unaccent('creme brulee');`,
          note: "To index this expression, wrap unaccent in an IMMUTABLE SQL function and index that function.",
        },
      ],
    });
  }

  if (hasFuzzy) {
    sections.push({
      title: "Compare strings with fuzzystrmatch",
      snippets: [
        { label: "Edit distance between two strings", code: "SELECT levenshtein('kitten', 'sitting');" },
        {
          label: "Phonetic codes for sounds-alike matching",
          code: "SELECT soundex('Robert'), metaphone('Thompson', 10), dmetaphone('Schmidt');",
        },
      ],
    });
  }

  return (
    <ExtensionGuide
      service={service}
      title="Text search"
      intro="pg_trgm splits text into three-character groups (trigrams) to measure how similar two strings are. Use it for typo-tolerant search, autocomplete and fast LIKE queries."
      extensions={["pg_trgm", ...(hasUnaccent ? ["unaccent"] : []), ...(hasFuzzy ? ["fuzzystrmatch"] : [])]}
      connection={connection}
      sections={sections}
      testId="console-extension-tab-text-search"
    />
  );
};

export default TextSearchTab;
