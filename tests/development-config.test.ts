import { describe, expect, it } from "vitest";
import { authenticationEnabled } from "../src/config/development";
describe("development authentication switch", () => {
  it("defaults development to local without login and requires explicit opt-in", () => {
    expect(authenticationEnabled(true)).toBe(false);
    expect(authenticationEnabled(true, "false")).toBe(false);
    expect(authenticationEnabled(true, "true")).toBe(true);
  });
  it("cannot disable authentication in a release bundle", () => {
    for (const flag of [undefined, "false", "true", ""])
      expect(authenticationEnabled(false, flag)).toBe(true);
  });
});
