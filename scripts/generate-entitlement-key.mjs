// Owner-invoked setup only. Private material is written to a gitignored file and
// never printed. Supabase receives the PKCS8 secret; the app receives public hex.
import { generateKeyPairSync } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv.includes('--help')) {
  console.log('Usage: node scripts/generate-entitlement-key.mjs');
  console.log('Creates a new private signing key in the repository .tmp folder and prints only its public key. No existing key is overwritten.');
  process.exit(0);
}
if (process.argv.length > 2) throw new Error('Unexpected arguments. Use --help for usage.');
const secretPath = fileURLToPath(new URL('../.tmp/daywrite-offline-entitlement-secret.env', import.meta.url));
await mkdir(path.dirname(secretPath), { recursive: true });
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
if (typeof jwk.x !== 'string') throw new Error('The generated public key is unavailable.');
const publicBytes = Buffer.from(jwk.x, 'base64url');
if (publicBytes.length !== 32) throw new Error('Unexpected Ed25519 public key size.');
const privateBase64 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
await writeFile(secretPath, `OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8=${privateBase64}\n`, { flag: 'wx', mode: 0o600 });
console.log(`Private signing key written to ${secretPath}. Existing files are never overwritten.`);
console.log(`EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY=${publicBytes.toString('hex')}`);
console.log('Keep the private file out of source control. Import it into Supabase Edge Function secrets, then secure or remove the local copy.');
