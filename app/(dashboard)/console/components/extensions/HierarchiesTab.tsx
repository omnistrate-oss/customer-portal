"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";

import ExtensionGuide from "./ExtensionGuide";

const HierarchiesTab: FC<ConsoleExtraTabProps> = ({ service, connection }) => (
  <ExtensionGuide
    service={service}
    title="Hierarchies"
    intro="ltree stores a path of labels, such as Top.Science.Astronomy, and queries ancestors and descendants without recursive joins. Use it for category trees, org charts and file paths."
    extensions={["ltree"]}
    connection={connection}
    testId="console-extension-tab-hierarchies"
    sections={[
      {
        title: "Store paths",
        snippets: [
          {
            label: "Create a table with an ltree column",
            code: `CREATE TABLE categories (
  id bigserial PRIMARY KEY,
  path ltree NOT NULL
);

INSERT INTO categories (path) VALUES
  ('Top'), ('Top.Science'), ('Top.Science.Astronomy'),
  ('Top.Science.Astronomy.Cosmology'), ('Top.Hobbies.Amateurs_Astronomy');`,
          },
        ],
      },
      {
        title: "Query the tree",
        snippets: [
          { label: "Descendants of a node", code: "SELECT path FROM categories WHERE path <@ 'Top.Science';" },
          {
            label: "Ancestors of a node",
            code: "SELECT path FROM categories WHERE path @> 'Top.Science.Astronomy.Cosmology';",
          },
          { label: "Pattern match on labels", code: "SELECT path FROM categories WHERE path ~ '*.Astronomy.*';" },
          { label: "Depth of each node", code: "SELECT path, nlevel(path) AS depth FROM categories ORDER BY path;" },
        ],
      },
      {
        title: "Index the paths",
        snippets: [
          {
            label: "GiST index for ancestor and descendant queries",
            code: "CREATE INDEX categories_path_idx ON categories USING gist (path);",
          },
        ],
      },
    ]}
  />
);

export default HierarchiesTab;
