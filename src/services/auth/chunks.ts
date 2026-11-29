const encoder = new TextEncoder();
export function splitSecureValue(value: string, maxBytes = 1800): string[] {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const symbol of value) {
    const symbolBytes = encoder.encode(symbol).length;
    if (bytes + symbolBytes > maxBytes && current) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += symbol;
    bytes += symbolBytes;
  }
  if (current) parts.push(current);
  if (parts.length < 1 || parts.length > 64)
    throw new Error(
      "The secure session exceeds this device storage limit. Please contact support.",
    );
  return parts;
}
