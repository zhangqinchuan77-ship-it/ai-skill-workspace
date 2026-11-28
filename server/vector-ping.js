import net from "node:net";
import { scrubSecret } from "./db-ping.js";
import { vectorById } from "../src/lib/vectors.js";

function fail(message) {
  return { ok: false, message };
}

function targetFrom(body, spec) {
  const url = String(body?.url || "").trim();
  const host = String(body?.host || "").trim();
  if (url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error("URL is not valid. No default account was filled in.");
    }
    const postgres = parsed.protocol === "postgres:" || parsed.protocol === "postgresql:";
    if (!postgres && parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Only http, https, or postgres URLs can be tested. No default account was filled in.");
    }
    const port = Number(parsed.port || (parsed.protocol === "https:" ? 443 : postgres ? 5432 : 80));
    return { host: parsed.hostname, port, label: `${parsed.hostname}:${port}` };
  }
  if (!host) return null;
  const port = Number(body?.port || spec.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("No usable port. No default account was filled in.");
  }
  return { host, port, label: `${host}:${port}` };
}

function probe(target) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: target.host, port: target.port });
    const timer = setTimeout(() => {
      socket.destroy();
      const error = new Error("ETIMEDOUT");
      error.code = "ETIMEDOUT";
      reject(error);
    }, 2000);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve();
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

export async function pingVector(body) {
  const spec = vectorById(String(body?.type || ""));
  if (!spec) return fail("Unsupported vector store.");
  const secret = [body?.key, body?.token, body?.password, body?.url].map((item) => String(item || "").trim()).filter(Boolean);
  let target;
  try {
    target = targetFrom(body, spec);
  } catch (error) {
    return fail(secret.reduce((text, hidden) => scrubSecret(text, hidden), error.message));
  }
  if (!target) return fail("No URL. No default account was filled in.");
  try {
    await probe(target);
    return { ok: true, message: `${spec.label} is reachable at ${target.label}. The API key was not sent and was not written to a file.` };
  } catch (error) {
    const detail = secret.reduce((text, hidden) => scrubSecret(text, hidden), error?.message || "connection failed");
    const refused = /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EHOSTUNREACH|ECONNRESET/i.test(detail);
    const why = refused ? "not reachable" : "connection failed";
    return fail(`${spec.label} is ${why} at ${target.label}. ${detail}`.slice(0, 400));
  }
}

export function attachVectorPing(middlewares) {
  middlewares.use("/api/vector-ping", (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end(JSON.stringify({ ok: false, message: "Only POST is accepted." }));
      return;
    }
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 8000) {
        res.statusCode = 413;
        res.end(JSON.stringify({ ok: false, message: "Request is too large." }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", async () => {
      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, message: "Request is not JSON." }));
        return;
      }
      const result = await pingVector(body);
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify(result));
    });
  });
}
