import { createSign } from "node:crypto";
import { fetchWithTimeout } from "./types";

export interface GoogleServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export function parseServiceAccountJson(raw: string | undefined): GoogleServiceAccount | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;

  let jsonText = trimmed;
  if (!trimmed.startsWith("{")) {
    try {
      jsonText = Buffer.from(trimmed, "base64").toString("utf8");
    } catch {
      return null;
    }
  }

  try {
    const parsed = JSON.parse(jsonText) as Partial<GoogleServiceAccount>;
    if (!parsed.client_email || !parsed.private_key) return null;
    return {
      client_email: String(parsed.client_email).trim(),
      private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
      token_uri: parsed.token_uri ? String(parsed.token_uri) : "https://oauth2.googleapis.com/token",
    };
  } catch {
    return null;
  }
}

export function createGoogleJwt(
  sa: GoogleServiceAccount,
  scopes: string[],
  nowSec: number = Math.floor(Date.now() / 1000),
): string {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: scopes.join(" "),
      aud: sa.token_uri || "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  ).toString("base64url");

  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(sa.private_key).toString("base64url");

  return `${signingInput}.${signature}`;
}

export async function getGoogleAccessToken(scopes: string[]): Promise<string> {
  const sa = parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!sa) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON не задан или некорректен");
  }

  const assertion = createGoogleJwt(sa, scopes);
  const tokenUrl = sa.token_uri || "https://oauth2.googleapis.com/token";
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetchWithTimeout(
    tokenUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    },
    12_000,
  );

  const json = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `Google OAuth HTTP ${res.status}`);
  }
  return json.access_token;
}
