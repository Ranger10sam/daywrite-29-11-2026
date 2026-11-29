import { gcm } from "@noble/ciphers/aes.js";
import { bytesToHex, hexToBytes } from "@noble/ciphers/utils.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { z } from "zod";

const ROUNDS = 600000;
const MAX_BYTES = 10 * 1024 * 1024;
const encoder = new TextEncoder();
const aad = encoder.encode(
  "daywrite.backup.v1:aes-256-gcm:pbkdf2-sha256:600000",
);
const envelopeSchema = z
  .object({
    format: z.literal("daywrite.encrypted"),
    version: z.literal(1),
    cipher: z.literal("AES-256-GCM"),
    kdf: z.literal("PBKDF2-SHA256"),
    iterations: z.literal(ROUNDS),
    salt: z.string().regex(/^[a-f0-9]{32}$/),
    nonce: z.string().regex(/^[a-f0-9]{24}$/),
    ciphertext: z
      .string()
      .max((MAX_BYTES + 16) * 2)
      .regex(/^(?:[a-f0-9]{2}){16,}$/),
  })
  .strict();
async function randomBytes(length: number): Promise<Uint8Array> {
  if (globalThis.crypto?.getRandomValues)
    return globalThis.crypto.getRandomValues(new Uint8Array(length));
  const Crypto = await import("expo-crypto");
  return Crypto.getRandomBytesAsync(length);
}
function validatePassword(password: string): void {
  if (password.length < 10 || password.length > 1024)
    throw new Error("Use a backup password between 10 and 1,024 characters.");
}
export async function encryptBackup(
  plaintext: string,
  password: string,
): Promise<string> {
  validatePassword(password);
  const data = encoder.encode(plaintext);
  if (data.length > MAX_BYTES)
    throw new Error("This backup exceeds the 10 MB import limit.");
  const salt = await randomBytes(16);
  const nonce = await randomBytes(12);
  // A fresh random salt derives a new key for every export; nonce reuse cannot
  // occur under a reused password-derived key across exports.
  const key = await pbkdf2Async(sha256, encoder.encode(password), salt, {
    c: ROUNDS,
    dkLen: 32,
    asyncTick: 10,
  });
  try {
    const ciphertext = gcm(key, nonce, aad).encrypt(data);
    return JSON.stringify({
      format: "daywrite.encrypted",
      version: 1,
      cipher: "AES-256-GCM",
      kdf: "PBKDF2-SHA256",
      iterations: ROUNDS,
      salt: bytesToHex(salt),
      nonce: bytesToHex(nonce),
      ciphertext: bytesToHex(ciphertext),
    });
  } finally {
    key.fill(0);
  }
}
export async function decryptBackup(
  serialized: string,
  password: string,
): Promise<string> {
  validatePassword(password);
  if (serialized.length > MAX_BYTES * 2 + 2048)
    throw new Error("This backup exceeds the import limit.");
  const parsed = envelopeSchema.safeParse(JSON.parse(serialized));
  if (!parsed.success)
    throw new Error("This is not a supported encrypted Daywrite backup.");
  const envelope = parsed.data;
  const key = await pbkdf2Async(
    sha256,
    encoder.encode(password),
    hexToBytes(envelope.salt),
    { c: ROUNDS, dkLen: 32, asyncTick: 10 },
  );
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      gcm(key, hexToBytes(envelope.nonce), aad).decrypt(
        hexToBytes(envelope.ciphertext),
      ),
    );
  } catch {
    throw new Error(
      "The backup password is incorrect or the file has been changed.",
    );
  } finally {
    key.fill(0);
  }
}
