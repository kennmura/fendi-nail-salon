// Local Miniflare only. No API tokens, remote bindings, or deployment required.
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { projectRoot } from "./sites-env.mjs";

// Match the placeholder binding and local storage directory in vite.config.ts.
const runtime = new Miniflare(convertV4MiniflareOptions({
  script: "export default { fetch() { return new Response(null, {status:404}); } };",
  modules: true,
  cf: false,
  d1Databases: { DB: "00000000-0000-4000-8000-000000000000" },
  resourcePersistencePath: resolve(projectRoot, ".wrangler/state/v3"),
}));

try {
  const db = await runtime.getD1Database("DB");
  const files = (await readdir("drizzle")).filter(file => file.endsWith(".sql")).sort();
  // Initial previews may have had some of these migrations applied by hand.
  // Make each additive DDL operation repeatable, including the new token column.
  for (const file of files) {
    const source = await readFile(resolve("drizzle", file), "utf8");
    const batch = [];
    for (const sql of source.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) {
      if (/^CREATE (?:TABLE|(?:UNIQUE )?INDEX) /i.test(sql)) {
        batch.push(db.prepare(sql.replace(/^(CREATE (?:TABLE|(?:UNIQUE )?INDEX)) (?!IF NOT EXISTS )/i, "$1 IF NOT EXISTS ")));
        continue;
      }
      const column = /^ALTER TABLE [`"]?(\w+)[`"]? ADD (?:COLUMN )?[`"]?(\w+)[`"]? /i.exec(sql);
      if (!column) throw new Error("Review this migration before applying it to the preview: " + file);
      const {results} = await db.prepare("PRAGMA table_info(" + column[1] + ")").all();
      if (!results.some(item => item.name === column[2])) batch.push(db.prepare(sql));
    }
    if (batch.length) await db.batch(batch);
  }
  console.log("Local preview database ready in .wrangler/state. Checked " + files.length + " migrations.");
} finally {
  await runtime.dispose();
}
