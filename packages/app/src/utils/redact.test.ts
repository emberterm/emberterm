import { describe, it, expect } from "vitest";
import { MASK, redactSecrets } from "./redact.js";

describe("redactSecrets", () => {
  it("masks a Bearer token and counts it once", () => {
    expect(redactSecrets("Authorization: Bearer abc12345def")).toEqual({
      text: `Authorization: Bearer ${MASK}`,
      count: 1,
    });
  });

  it("masks a Bearer token inside a quoted header", () => {
    expect(redactSecrets('curl -H "Authorization: Bearer abc12345def"')).toEqual({
      text: `curl -H "Authorization: Bearer ${MASK}"`,
      count: 1,
    });
  });

  it("keeps the key and separator, masks only the value", () => {
    expect(redactSecrets("CLOUDFLARE_API_TOKEN=abcd1234efgh")).toEqual({ text: `CLOUDFLARE_API_TOKEN=${MASK}`, count: 1 });
    expect(redactSecrets("password: hunter22")).toEqual({ text: `password: ${MASK}`, count: 1 });
    expect(redactSecrets('api_key = "xyz98765"')).toEqual({ text: `api_key = "${MASK}"`, count: 1 });
  });

  it("masks a whole private key block", () => {
    const pem = "-----BEGIN RSA PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END RSA PRIVATE KEY-----";
    expect(redactSecrets(`before\n${pem}\nafter`)).toEqual({ text: `before\n${MASK}\nafter`, count: 1 });
  });

  it("masks known token prefixes", () => {
    const cases = [
      "sk-" + "a1B2c3D4e5F6g7H8i9J0k1L2",
      "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8",
      "github_pat_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4",
      "AKIA" + "ABCDEFGHIJKLMNOP",
    ];
    for (const token of cases) {
      expect(redactSecrets(`got ${token} here`)).toEqual({ text: `got ${MASK} here`, count: 1 });
    }
  });

  it("masks long mixed-case and base64 runs", () => {
    const mixed = "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5bC7d";
    expect(redactSecrets(mixed)).toEqual({ text: MASK, count: 1 });
    const b64 = "dGhpcyBpcyBhIGxvbmcgYmFzZTY0IHN0cmluZyB0aGF0IGlzIG1hc2tlZA==";
    expect(redactSecrets(b64).count).toBe(1);
  });

  it("leaves hashes, URLs and ordinary text alone (git SHA, sha256, URL)", () => {
    const sha1 = "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3";
    const sha256 = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
    for (const text of [
      sha1,
      sha256,
      `commit ${sha1}`,
      "https://dash.cloudflare.com/login?redirect=%2Fworkers",
      "token expired",
      "cf workers list",
      "",
    ]) {
      expect(redactSecrets(text)).toEqual({ text, count: 0 });
    }
  });

  it("counts two secrets in one text", () => {
    const out = redactSecrets("a=1 password=hunter22 and Bearer abc12345def");
    expect(out.count).toBe(2);
    expect(out.text).toBe(`a=1 password=${MASK} and Bearer ${MASK}`);
  });
});

describe("redactSecrets: shapes found by review", () => {
  it("masks the credential of any Authorization scheme, keeping the scheme word", () => {
    expect(redactSecrets("Authorization: Basic dXNlcjpodW50ZXIyMg==")).toEqual({ text: `Authorization: Basic ${MASK}`, count: 1 });
    expect(redactSecrets("Authorization: Token 9944b09199c62bcf9418ad846dd0e4bbdfc6ee4b")).toEqual({
      text: `Authorization: Token ${MASK}`,
      count: 1,
    });
    expect(redactSecrets("Authorization: abcdef1234")).toEqual({ text: `Authorization: ${MASK}`, count: 1 });
  });

  it("masks JSON values whose key is quoted", () => {
    expect(redactSecrets('{"api_token": "abcd1234efgh", "password": "hunter22"}')).toEqual({
      text: `{"api_token": "${MASK}", "password": "${MASK}"}`,
      count: 2,
    });
  });

  it("masks JSON typed inside a shell string, where the quotes are backslash-escaped", () => {
    expect(redactSecrets('curl -d "{\\"api_token\\": \\"abcd1234efgh\\"}"')).toEqual({
      text: `curl -d "{\\"api_token\\": \\"${MASK}\\"}"`,
      count: 1,
    });
    expect(redactSecrets("curl -d '{\"password\":\"hunter22\"}'")).toEqual({ text: `curl -d '{"password":"${MASK}"}'`, count: 1 });
  });

  it("masks private key variables, password flags, URL credentials and GitLab tokens", () => {
    const hex64 = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
    expect(redactSecrets(`PRIVATE_KEY=${hex64}`)).toEqual({ text: `PRIVATE_KEY=${MASK}`, count: 1 });
    expect(redactSecrets("cf login --password hunter22")).toEqual({ text: `cf login --password ${MASK}`, count: 1 });
    expect(redactSecrets("cf login --token=abc12345")).toEqual({ text: `cf login --token=${MASK}`, count: 1 });
    expect(redactSecrets("git clone https://bob:pass1234@example.com/x.git")).toEqual({
      text: `git clone https://bob:${MASK}@example.com/x.git`,
      count: 1,
    });
    expect(redactSecrets("glpat-" + "a1B2c3D4e5F6g7H8i9J0")).toEqual({ text: MASK, count: 1 });
    expect(redactSecrets("0123456789abcdef0123456789abcdef01234")).toEqual({ text: MASK, count: 1 }); // 37 hex: a Cloudflare global key
  });

  it("leaves login URLs, UUIDs, account ids, addresses and identifiers alone", () => {
    const url =
      "https://dash.cloudflare.com/oauth2/auth?response_type=code&client_id=54d11594-84e4-41aa-b438-e81b8fa78ee7" +
      "&redirect_uri=http%3A%2F%2Flocalhost%3A8976%2Foauth%2Fcallback&scope=account%3Aread" +
      "&state=Qh8KzY3pL0nWmT5xR2vB9cD4eF6gH1jA&code_challenge=Zx9Yw8Vv7Uu6Tt5Ss4Rr3Qq2Pp1Oo0Nn9Mm8Ll7Kk6&code_challenge_method=S256";
    for (const text of [
      url,
      "request id 54d11594-84e4-41aa-b438-e81b8fa78ee7",
      "account 023e105f4ecef8ad9ca31a8372d0c353",
      "to 0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
      "test_should_return_404_when_the_user_is_missing",
    ]) {
      expect(redactSecrets(text)).toEqual({ text, count: 0 });
    }
  });

  it("stays fast on a very long run of word characters", () => {
    const line = "ab1-".repeat(50_000);
    const t0 = performance.now();
    redactSecrets(line);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
