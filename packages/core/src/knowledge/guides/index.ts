// OWNER: knowledge agent. Contract: see ../../types.ts

import type { MigrationGuide } from "../../types";
import { C_OPENSSL_GUIDES } from "./c";
import { DOTNET_GUIDES } from "./dotnet";
import { GO_GUIDES } from "./go";
import { JAVA_GUIDES } from "./java";
import { JWT_GUIDES } from "./jwt";
import { NODE_GUIDES } from "./node";
import { PATTERNS_GUIDES } from "./patterns";
import { PYTHON_GUIDES } from "./python";
import { RUST_GUIDES } from "./rust";
import { SERVERS_GUIDES } from "./servers";
import { SSH_GUIDES } from "./ssh";

/** All migration guides, grouped roughly by platform. */
export const ALL_GUIDES: MigrationGuide[] = [
  ...C_OPENSSL_GUIDES,
  ...DOTNET_GUIDES,
  ...GO_GUIDES,
  ...JAVA_GUIDES,
  ...JWT_GUIDES,
  ...NODE_GUIDES,
  ...PATTERNS_GUIDES,
  ...PYTHON_GUIDES,
  ...RUST_GUIDES,
  ...SERVERS_GUIDES,
  ...SSH_GUIDES,
];
