import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { authorizeUrl, exchangeCode, pkceChallenge, verifyIdToken, type Jwks } from "./telegram-oidc";

const NOW = 1_800_000_000;
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwks: Jwks = {
  keys: [
    { ...rsa.publicKey.export({ format: "jwk" }), kid: "rsa1", alg: "RS256" },
    { ...ec.publicKey.export({ format: "jwk" }), kid: "ec1", alg: "ES256" },
  ],
};

function token(claims: Record<string, unknown>, alg: "RS256" | "ES256" = "RS256") {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = enc({ alg, kid: alg === "RS256" ? "rsa1" : "ec1", typ: "JWT" });
  const body = enc(claims);
  const sig =
    alg === "RS256"
      ? sign("sha256", Buffer.from(`${head}.${body}`), rsa.privateKey)
      : sign("sha256", Buffer.from(`${head}.${body}`), { key: ec.privateKey, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${sig.toString("base64url")}`;
}

const good = {
  iss: "https://oauth.telegram.org",
  aud: "7700112233",
  sub: "1234123412341234123",
  iat: NOW - 10,
  exp: NOW + 3600,
  nonce: "n1",
  id: 987654321,
  name: "Artur P",
  preferred_username: "artur",
  phone_number: "998901234567",
};
const opts = { clientId: "7700112233", nonce: "n1", jwks, nowSeconds: NOW };

describe("verifyIdToken", () => {
  it("accepts RS256 and ES256 tokens and maps id (not sub) to the Telegram user", () => {
    for (const alg of ["RS256", "ES256"] as const) {
      expect(verifyIdToken(token(good, alg), opts)).toEqual({
        telegramId: 987654321,
        sub: "1234123412341234123",
        name: "Artur P",
        username: "artur",
        picture: undefined,
        phone: "+998901234567",
      });
    }
  });

  it("rejects wrong issuer, audience, nonce, expired and tampered tokens", () => {
    expect(verifyIdToken(token({ ...good, iss: "https://evil" }), opts)).toBeNull();
    expect(verifyIdToken(token({ ...good, aud: "1" }), opts)).toBeNull();
    expect(verifyIdToken(token({ ...good, nonce: "other" }), opts)).toBeNull();
    expect(verifyIdToken(token({ ...good, exp: NOW }), opts)).toBeNull();
    const [h, , s] = token(good).split(".");
    const forged = Buffer.from(JSON.stringify({ ...good, id: 1 })).toString("base64url");
    expect(verifyIdToken(`${h}.${forged}.${s}`, opts)).toBeNull();
    expect(verifyIdToken("not.a.jwt", opts)).toBeNull();
  });

  it("works without phone consent", () => {
    const noPhone: Record<string, unknown> = { ...good };
    delete noPhone.phone_number;
    expect(verifyIdToken(token(noPhone), opts)?.phone).toBeUndefined();
  });
});

describe("authorize and token exchange", () => {
  it("builds a PKCE authorization URL with the phone scope", () => {
    const url = new URL(
      authorizeUrl({ clientId: "7700112233", redirectUri: "https://fikr.uz/api/auth/telegram/callback" }, {
        state: "st",
        verifier: "v".repeat(43),
        nonce: "n1",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://oauth.telegram.org/auth");
    expect(url.searchParams.get("scope")).toBe("openid profile phone");
    expect(url.searchParams.get("code_challenge")).toBe(pkceChallenge("v".repeat(43)));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("exchanges the code with Basic auth and returns the id_token", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>).authorization).toBe(
        `Basic ${Buffer.from("7700112233:secret").toString("base64")}`,
      );
      expect(String(init.body)).toContain("code_verifier=ver");
      return new Response(JSON.stringify({ id_token: "jwt", access_token: "a" }));
    });
    const client = { clientId: "7700112233", clientSecret: "secret", redirectUri: "https://x/cb" };
    expect(await exchangeCode(client, "code", "ver", fetchMock as unknown as typeof fetch)).toBe("jwt");
  });
});
