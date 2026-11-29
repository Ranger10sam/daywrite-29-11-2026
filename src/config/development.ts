/** Login can be disabled only in a development bundle, never in a release. */
export function authenticationEnabled(
  development: boolean,
  flag?: string,
): boolean {
  return !development || flag === "true";
}
export function isLocalOnlyDevelopment(): boolean {
  return !authenticationEnabled(
    typeof __DEV__ !== "undefined" && __DEV__,
    process.env.EXPO_PUBLIC_DEV_AUTH_ENABLED,
  );
}
