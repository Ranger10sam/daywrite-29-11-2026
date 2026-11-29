export interface ServerEntitlementRow {
  active: boolean;
  expires_at: string | null;
  verified_at: string;
  environment: "PRODUCTION" | "SANDBOX";
}
export function serverGrantsPro(
  row: ServerEntitlementRow | null,
  development: boolean,
  now = Date.now(),
): boolean {
  if (!row || !row.active || !row.expires_at) return false;
  const expiry = Date.parse(row.expires_at);
  const verified = Date.parse(row.verified_at);
  return (
    Number.isFinite(expiry) &&
    Number.isFinite(verified) &&
    expiry > now &&
    verified <= now + 60000 &&
    now - verified < 30 * 86400000 &&
    (row.environment === "PRODUCTION" || development)
  );
}

export function liveServerGrantsPro(
  row: ServerEntitlementRow | null,
  serverPolicy: boolean | null,
  now = Date.now(),
): boolean {
  // Genuine Play test purchases may run inside a release-signed internal build.
  // Only the authenticated server's explicit development policy can authorize
  // SANDBOX rows; a production server defaults to false for those rows.
  const allowed = serverPolicy ?? row?.environment === "PRODUCTION";
  return (
    allowed &&
    serverGrantsPro(
      row,
      row?.environment === "SANDBOX" && serverPolicy === true,
      now,
    )
  );
}
