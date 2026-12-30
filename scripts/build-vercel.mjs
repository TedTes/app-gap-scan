// Builds the hosted version for Vercel (Build Output API): one Node function serving the page, the read API and /mcp.
// Run by Vercel as the build command; locally: npm run build:vercel, then look in .vercel/output/.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const out = ".vercel/output", fn = path.join(out, "functions/index.func");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ["src/vercel.ts"], bundle: true, platform: "node", format: "esm", target: "node22",
  outfile: path.join(fn, "index.mjs"), logLevel: "warning",
  // Some dependencies are CommonJS and call require().
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
for (const f of ["ui.html", "engine.js"]) fs.copyFileSync(path.join("src", f), path.join(fn, f));
fs.writeFileSync(path.join(fn, ".vc-config.json"), JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 30 }, null, 2));
fs.writeFileSync(path.join(out, "config.json"), JSON.stringify({ version: 3, routes: [{ src: "/(.*)", dest: "/index" }] }, null, 2));
console.log("Built .vercel/output (function: index)");
