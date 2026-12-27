import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
const { useApp } = await import("@/store/app");

describe("Anytime TD floor", () => {
  const migrate = useApp.persist.getOptions().migrate!;
  it("starts at 0.5%", () => expect(useApp.getState().edgePrefs.atdThreshold).toBe(0.5));
  it("moves the old 1% default to 0.5% and keeps the main floor", async () => {
    expect(await migrate({ edgePrefs: { threshold: 25, minLiquidity: 10, atdThreshold: 1 } }, 13)).toMatchObject({ edgePrefs: { threshold: 25, atdThreshold: 0.5 } });
  });
  it("leaves a floor someone picked alone", async () => {
    expect(await migrate({ edgePrefs: { threshold: 25, minLiquidity: 10, atdThreshold: 3 } }, 13)).toMatchObject({ edgePrefs: { atdThreshold: 3 } });
  });
});
