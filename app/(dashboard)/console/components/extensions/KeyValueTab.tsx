"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";

import ExtensionGuide from "./ExtensionGuide";

const KeyValueTab: FC<ConsoleExtraTabProps> = ({ service, connection }) => (
  <ExtensionGuide
    service={service}
    title="Key-value"
    intro="hstore stores sets of string keys and values in a single column. It suits sparse attributes, such as product properties, that do not need their own columns."
    extensions={["hstore"]}
    connection={connection}
    testId="console-extension-tab-key-value"
    sections={[
      {
        title: "Store attributes",
        snippets: [
          {
            label: "Create a table with an hstore column",
            code: `CREATE TABLE products (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  attrs hstore
);

INSERT INTO products (name, attrs) VALUES
  ('T-shirt', 'color => blue, size => M'),
  ('Mug', 'color => white, material => ceramic');`,
          },
        ],
      },
      {
        title: "Query attributes",
        snippets: [
          { label: "Read one key", code: "SELECT name, attrs -> 'color' AS color FROM products;" },
          { label: "Rows that have a key", code: "SELECT name FROM products WHERE attrs ? 'size';" },
          {
            label: "Rows that contain key-value pairs",
            code: "SELECT name FROM products WHERE attrs @> 'color => blue';",
          },
          {
            label: "Add or replace a key",
            code: "UPDATE products SET attrs = attrs || 'stock => 12' WHERE name = 'Mug';",
          },
        ],
      },
      {
        title: "Index for containment queries",
        snippets: [
          {
            label: "GIN index on the hstore column",
            code: "CREATE INDEX products_attrs_idx ON products USING gin (attrs);",
          },
        ],
      },
    ]}
  />
);

export default KeyValueTab;
