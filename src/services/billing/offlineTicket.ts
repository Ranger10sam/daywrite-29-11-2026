import { ed25519 } from "@noble/curves/ed25519.js";
import { hexToBytes } from "@noble/hashes/utils.js";
import { z } from "zod";

export const OFFLINE_TICKET_MAX_AGE_MS = 48 * 60 * 60 * 1000;
export const offlineTicketSchema = z
  .object({
    payload: z
      .string()
      .min(1)
      .max(2048)
      .regex(/^[A-Za-z0-9_-]+$/),
    signature: z
      .string()
      .length(86)
      .regex(/^[A-Za-z0-9_-]+$/),
  })
  .strict();
export type OfflineTicket = z.infer<typeof offlineTicketSchema>;
const claimsSchema = z
  .object({
    version: z.literal(1),
    sub: z.uuid(),
    pro: z.boolean(),
    verifiedAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    aud: z.literal("daywrite-google-play-offline-v1"),
  })
  .strict();
export type OfflineClaims = z.infer<typeof claimsSchema>;
function decodeBase64Url(encoded: string): Uint8Array {
  return Uint8Array.from(
    atob(
      encoded.replace(/-/g, "+").replace(/_/g, "/") +
        "=".repeat((4 - (encoded.length % 4)) % 4),
    ),
    (c) => c.charCodeAt(0),
  );
}
export function verifyOfflineTicket(
  input: unknown,
  ownerId: string,
  publicKeyHex: string,
  now = Date.now(),
  lastSeen = 0,
): OfflineClaims | null {
  try {
    if (
      !/^[a-fA-F0-9]{64}$/.test(publicKeyHex) ||
      !Number.isFinite(now) ||
      !Number.isFinite(lastSeen) ||
      now + 60000 < lastSeen
    )
      return null;
    const ticket = offlineTicketSchema.parse(input);
    const bytes = decodeBase64Url(ticket.payload);
    const signature = decodeBase64Url(ticket.signature);
    if (
      signature.length !== 64 ||
      !ed25519.verify(signature, bytes, hexToBytes(publicKeyHex), {
        zip215: false,
      })
    )
      return null;
    const claims = claimsSchema.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
    const verified = Date.parse(claims.verifiedAt);
    const expires = Date.parse(claims.expiresAt);
    if (
      claims.sub !== ownerId ||
      verified > now + 60000 ||
      expires <= now ||
      expires <= verified ||
      expires - verified > OFFLINE_TICKET_MAX_AGE_MS
    )
      return null;
    return claims;
  } catch {
    return null;
  }
}
