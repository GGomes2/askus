import { mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  write: false,
});

await mkdir("dist", { recursive: true });
await writeFile("dist/widget.js", outputFiles[0].text);
await writeFile("dist/widget.json", JSON.stringify(outputFiles[0].text));
