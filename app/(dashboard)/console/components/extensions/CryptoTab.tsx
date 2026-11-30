"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";
import { getResultParams } from "../../utils";

import ExtensionGuide, { GuideSection } from "./ExtensionGuide";

const CryptoTab: FC<ConsoleExtraTabProps> = ({ service, instance, connection }) => {
  const params = getResultParams(instance);
  const hasPgcrypto = params.extPgcrypto === "present";
  const hasUuidOssp = params.extUuidOssp === "present";
  const sections: GuideSection[] = [];

  if (hasPgcrypto) {
    sections.push(
      {
        title: "Hash and check passwords",
        snippets: [
          {
            label: "Store a bcrypt hash",
            code: `CREATE TABLE accounts (
  id bigserial PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL
);

INSERT INTO accounts (email, password_hash)
VALUES ('jane@example.com', crypt('change-me', gen_salt('bf', 10)));`,
          },
          {
            label: "Check a password",
            code: `SELECT id FROM accounts
WHERE email = 'jane@example.com'
  AND password_hash = crypt('change-me', password_hash);`,
          },
        ],
      },
      {
        title: "Digests and encryption",
        snippets: [
          { label: "SHA-256 digest as hex", code: "SELECT encode(digest('hello', 'sha256'), 'hex');" },
          {
            label: "Symmetric encryption with a passphrase",
            code: `SELECT pgp_sym_decrypt(
  pgp_sym_encrypt('card ending 4242', 'passphrase'),
  'passphrase'
);`,
            note: "Keep passphrases out of SQL history in production, for example by passing them as query parameters.",
          },
          { label: "Random UUID (version 4)", code: "SELECT gen_random_uuid();" },
        ],
      }
    );
  }

  if (hasUuidOssp) {
    sections.push({
      title: "Generate UUIDs with uuid-ossp",
      snippets: [
        { label: "Random and time-based UUIDs", code: "SELECT uuid_generate_v4(), uuid_generate_v1mc();" },
        {
          label: "UUID primary key with a default",
          code: `CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at timestamptz NOT NULL DEFAULT now()
);`,
        },
      ],
    });
  }

  return (
    <ExtensionGuide
      service={service}
      title="Crypto and UUIDs"
      intro="pgcrypto adds hashing, password hashing and encryption functions; uuid-ossp generates UUIDs in several versions. Both run inside the database, so values never leave it in plain text."
      extensions={[...(hasPgcrypto ? ["pgcrypto"] : []), ...(hasUuidOssp ? ["uuid-ossp"] : [])]}
      connection={connection}
      sections={sections}
      testId="console-extension-tab-crypto"
    />
  );
};

export default CryptoTab;
