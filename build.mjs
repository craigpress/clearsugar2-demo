import { build } from "esbuild";
import { readFileSync } from "node:fs";

const captures = Object.fromEntries(["history","mixed","sparse"].map(id => [
  id, "data:image/png;base64," + readFileSync("bolus-" + id + ".png").toString("base64")
]));
await build({
  entryPoints: ["demo.jsx"], outfile: "demo.js", bundle: true, minify: true,
  legalComments: "inline", jsx: "automatic",
  define: { captures: JSON.stringify(captures), "process.env.NODE_ENV": '"production"' }
});
