import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REDIRECT = "http://127.0.0.1:8787/";
const AUTH_DIR = path.join(os.homedir(), ".skill-studio");
const SESSION_FILE = path.join(AUTH_DIR, "auth-session.json");
const OAUTH_FILE = path.join(AUTH_DIR, "oauth.json");

function pick(saved, name) {
  return String(process.env[name] || saved[name] || "").trim();
}

export function authConfig() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(OAUTH_FILE, "utf8"));
  } catch {
    saved = {};
  }
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) saved = {};
  return {
    google: {
      id: pick(saved, "GOOGLE_DESKTOP_CLIENT_ID") || pick(saved, "STUDIO_GOOGLE_CLIENT_ID"),
      secret: pick(saved, "GOOGLE_DESKTOP_CLIENT_SECRET") || pick(saved, "STUDIO_GOOGLE_CLIENT_SECRET"),
    },
    github: { id: pick(saved, "STUDIO_GITHUB_CLIENT_ID"), secret: pick(saved, "STUDIO_GITHUB_CLIENT_SECRET") },
  };
}

function ready(config, provider) {
  const item = config[provider];
  return Boolean(item?.id && item?.secret);
}

export function authProviders() {
  const config = authConfig();
  return { ok: true, google: Boolean(config.google.id), clientId: config.google.id };
}

function loadSession() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(SESSION_FILE, "utf8"));
  } catch {
    saved = {};
  }
  const now = Date.now();
  const states = {};
  const tickets = {};
  for (const [key, value] of Object.entries(saved.states || {})) {
    if (value?.provider === "google" && value.verifier && value.exp > now) states[key] = { provider: "google", verifier: String(value.verifier), exp: value.exp };
  }
  for (const [key, value] of Object.entries(saved.tickets || {})) {
    const profile = publicProfile(value?.profile);
    if (profile && value.exp > now) tickets[key] = { profile, exp: value.exp };
  }
  return { states, tickets };
}

function saveSession(session) {
  const clean = loadSession();
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  fs.writeFileSync(SESSION_FILE, JSON.stringify({
    states: { ...clean.states, ...(session.states || {}) },
    tickets: { ...clean.tickets, ...(session.tickets || {}) },
  }));
  fs.chmodSync(SESSION_FILE, 0o600);
}

function rememberState(provider) {
  const session = loadSession();
  const state = crypto.randomBytes(24).toString("base64url");
  const verifier = crypto.randomBytes(32).toString("base64url");
  session.states[state] = { provider, verifier, exp: Date.now() + 10 * 60 * 1000 };
  saveSession({ states: { [state]: session.states[state] } });
  return { state, verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url") };
}

export function authStart(provider) {
  if (provider !== "google") return { ok: false, code: "provider", message: "Only Google sign-in is available." };
  const config = authConfig();
  if (!ready(config, provider)) return { ok: false, code: "unconfigured", provider, message: `${provider} login is not configured on this computer.` };
  const pending = rememberState(provider);
  const url = provider === "google" ? new URL("https://accounts.google.com/o/oauth2/v2/auth") : new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config[provider].id);
  url.searchParams.set("redirect_uri", REDIRECT);
  url.searchParams.set("state", pending.state);
  url.searchParams.set("code_challenge", pending.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (provider === "google") {
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("prompt", "select_account");
  } else {
    url.searchParams.set("scope", "read:user user:email");
  }
  return { ok: true, url: url.toString() };
}

export function publicProfile(raw) {
  const provider = raw?.provider === "google" || raw?.provider === "github" ? raw.provider : "";
  const subject = String(raw?.subject || "").trim();
  if (!provider || !subject || subject.length > 80) return null;
  const profile = {
    provider,
    subject,
    name: String(raw.name || raw.login || provider).trim().slice(0, 40) || provider,
  };
  const login = String(raw.login || "").trim();
  const email = String(raw.email || "").trim();
  const avatar = String(raw.avatar || "").trim();
  if (login) profile.login = login.slice(0, 80);
  if (email) profile.email = email.slice(0, 120);
  if (/^https:\/\/\S+$/.test(avatar)) profile.avatar = avatar.slice(0, 2000);
  return profile;
}

async function tokenRequest(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  return response.json();
}

export async function authFinish(params) {
  const error = params.get("error") || "";
  if (error) {
    console.error("google-auth cancelled");
    return { ok: false, message: "Sign-in was cancelled." };
  }
  const code = params.get("code") || "";
  const state = params.get("state") || "";
  const session = loadSession();
  const pending = session.states[state];
  if (pending) {
    const next = loadSession();
    delete next.states[state];
    fs.writeFileSync(SESSION_FILE, JSON.stringify(next));
    fs.chmodSync(SESSION_FILE, 0o600);
  }
  if (!pending || pending.exp < Date.now() || !code) {
    console.error("google-auth missing-state");
    return { ok: false, message: "Sign-in did not finish." };
  }
  const config = authConfig();
  if (!ready(config, pending.provider)) return { ok: false, code: "unconfigured", message: "Sign-in is not configured on this computer." };
  const token = pending.provider === "google"
    ? await tokenRequest("https://oauth2.googleapis.com/token", {
      code,
      client_id: config.google.id,
      client_secret: config.google.secret,
      redirect_uri: REDIRECT,
      grant_type: "authorization_code",
      code_verifier: pending.verifier,
    })
    : await tokenRequest("https://github.com/login/oauth/access_token", {
      code,
      client_id: config.github.id,
      client_secret: config.github.secret,
      redirect_uri: REDIRECT,
      code_verifier: pending.verifier,
    });
  const access = String(token.access_token || "");
  if (!access) {
    const reason = String(token.error || "no-token").slice(0, 80);
    console.error(`google-auth token:${reason}`);
    return { ok: false, message: "The account service did not sign in.", code: reason };
  }
  const user = pending.provider === "google"
    ? await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { authorization: `Bearer ${access}` } }).then((response) => response.json())
    : await fetch("https://api.github.com/user", { headers: { accept: "application/vnd.github+json", authorization: `Bearer ${access}`, "user-agent": "skill-studio" } }).then((response) => response.json());
  const profile = publicProfile(pending.provider === "google"
    ? { provider: "google", subject: user.sub, name: user.name || user.email, login: user.email, email: user.email, avatar: user.picture }
    : { provider: "github", subject: user.id, name: user.name || user.login, login: user.login, email: user.email, avatar: user.avatar_url });
  if (!profile || profile.provider !== "google") return { ok: false, message: "The Google account could not be read." };
  return { ok: true, profile };
}

export function saveTicket(profile) {
  const id = crypto.randomBytes(24).toString("base64url");
  const ticket = { profile, exp: Date.now() + 2 * 60 * 1000 };
  saveSession({ tickets: { [id]: ticket } });
  return id;
}

export function takeTicket(id) {
  const item = loadSession().tickets[String(id || "")];
  if (!item || item.exp < Date.now() || item.profile?.provider !== "google") return null;
  return item.profile;
}

