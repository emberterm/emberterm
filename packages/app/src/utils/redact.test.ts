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
