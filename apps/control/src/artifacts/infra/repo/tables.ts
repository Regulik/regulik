import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { ArtifactHash } from "../../../../../../packages/contracts/route-manifest.ts";

export const artifacts = sqliteTable("artifacts", {
  hash: text("hash").$type<ArtifactHash>().primaryKey(),
  size: integer("size").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});
