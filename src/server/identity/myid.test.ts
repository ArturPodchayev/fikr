import { describe, expect, it } from "vitest";
import { myIdProvider } from "./myid";
import { trustLevelFor } from "./trust";
import { IdentityError } from "./types";

describe("myIdProvider", () => {
  it("demo mode verifies without personal data and is marked demo", async () => {
    const identity = await myIdProvider("demo").verify({ userId: "u1" });
    expect(identity).toEqual({ provider: "myid", subject: "demo:u1", payload: { mode: "demo" } });
    expect(trustLevelFor([identity])).toEqual({ level: "myid", demo: true });
  });

  it("live mode is not connected yet, off hides the button", async () => {
    await expect(myIdProvider("live").verify({ userId: "u1" })).rejects.toBeInstanceOf(IdentityError);
    expect(myIdProvider("off").available).toBe(false);
  });
});
