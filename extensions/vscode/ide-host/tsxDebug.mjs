import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const TYPESCRIPT = "/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript/lib/typescript.js";
const workDir = "/tmp/skill-studio-tsx";
const shimPath = path.join(workDir, "react-shim.cjs");

const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function vlq(segment) {
  let value = 0;
  let shift = 0;
  const out = [];
  for (const char of segment) {
    const digit = chars.indexOf(char);
    if (digit < 0) continue;
    value += (digit & 31) << shift;
    if (digit & 32) shift += 5;
    else {
      const negative = value & 1;
      value >>= 1;
      out.push(negative ? -value : value);
      value = 0;
      shift = 0;
    }
  }
  return out;
}

function segmentsFrom(mappings) {
  const segments = [];
  let genLine = 1;
  let srcLine = 0;
  String(mappings || "").split(";").forEach((line) => {
    let genCol = 0;
    if (line) {
      for (const piece of line.split(",")) {
        const numbers = vlq(piece);
        genCol += numbers[0] || 0;
        if (numbers.length >= 4) {
          srcLine += numbers[2] || 0;
          segments.push({ genLine, genCol, srcLine: srcLine + 1 });
        }
      }
    }
    genLine += 1;
  });
  return segments;
}

function mapFrom(mappings) {
  const segments = segmentsFrom(mappings);
  function toGenerated(srcLine) {
    const exact = segments.find((item) => item.srcLine === srcLine);
    if (exact) return exact.genLine;
    const earlier = [...segments].reverse().find((item) => item.srcLine <= srcLine);
    return earlier ? earlier.genLine : srcLine;
  }
  function sourceLine(genLine, genCol, sourcePoints) {
    const onLine = segments.filter((item) => item.genLine === genLine);
    const prior = onLine.filter((item) => item.genCol <= genCol);
    const picked = prior.length ? prior[prior.length - 1] : onLine[0];
    const mapped = picked ? picked.srcLine : genLine;
    const hits = (sourcePoints || []).filter((line) => toGenerated(line) === genLine);
    if (hits.length === 1) return hits[0];
    if (hits.includes(mapped)) return mapped;
    return hits.find((line) => line >= mapped) || mapped;
  }
  return { toGenerated, sourceLine };
}

function ensureShim() {
  fs.mkdirSync(workDir, { recursive: true });
  if (fs.existsSync(shimPath)) return shimPath;
  fs.writeFileSync(shimPath, `"use strict";
if (typeof globalThis.React === "undefined") {
  globalThis.React = {
    Fragment: "fragment",
    createElement(type, props, ...children) {
      const name = typeof type === "function" ? (type.name || "element") : type;
      return { type: name, props: props || {}, children };
    },
  };
}
`);
  return shimPath;
}

export function prepareJsx(file) {
  if (!fs.existsSync(TYPESCRIPT)) return { ok: false, done: true, message: "The TypeScript compiler is not available for JSX." };
  let source = "";
  try {
    source = fs.readFileSync(file, "utf8");
  } catch {
    return { ok: false, done: true, message: "The JSX file could not be read." };
  }
  if (source.length > 200000) return { ok: false, done: true, message: "The JSX file is too large to debug." };
  let typescript;
  try {
    typescript = require(TYPESCRIPT);
  } catch {
    return { ok: false, done: true, message: "The TypeScript compiler is not available for JSX." };
  }
  let compiled;
  try {
    compiled = typescript.transpileModule(source, {
      fileName: file.endsWith(".jsx") ? "app.jsx" : "app.tsx",
      compilerOptions: {
        jsx: typescript.JsxEmit.React,
        target: typescript.ScriptTarget.ES2022,
        module: typescript.ModuleKind.CommonJS,
        sourceMap: true,
      },
    });
  } catch (error) {
    return { ok: false, done: true, message: String(error?.message || "JSX could not be translated").slice(0, 180) };
  }
  const output = String(compiled.outputText || "").replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, "\n");
  if (!output.trim()) return { ok: false, done: true, message: "JSX did not produce any JavaScript." };
  let mappings = "";
  try {
    mappings = JSON.parse(compiled.sourceMapText || "{}").mappings || "";
  } catch {
    mappings = "";
  }
  ensureShim();
  const name = `${crypto.createHash("sha1").update(file).digest("hex").slice(0, 16)}.js`;
  const generated = path.join(workDir, name);
  fs.writeFileSync(generated, output);
  return { ok: true, file: generated, shim: shimPath, map: mapFrom(mappings) };
}
