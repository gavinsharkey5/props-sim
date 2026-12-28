import { describe, expect, it } from "vitest";
import { shortName } from "@/lib/names";

describe("short player names", () => {
  it("uses a first initial", () => {
    expect(shortName("Kenneth Walker III")).toBe("K. Walker III");
    expect(shortName("Amon-Ra St. Brown", ["Jameson Williams"])).toBe("A. St. Brown");
    expect(shortName("Nene")).toBe("Nene");
  });
  it("uses two letters when a teammate has the same initial and last name, with or without a suffix", () => {
    const atl = ["Bijan Robinson", "Brian Robinson Jr.", "Drake London"];
    expect(shortName("Bijan Robinson", atl)).toBe("Bi. Robinson");
    expect(shortName("Brian Robinson Jr.", atl)).toBe("Br. Robinson Jr.");
    expect(shortName("Drake London", atl)).toBe("D. London");
  });
  it("uses more letters, or the full name, when two aren't enough", () => {
    expect(shortName("Jalen Williams", ["Jaylin Williams"])).toBe("Jal. Williams");
    expect(shortName("Jaylin Williams", ["Jalen Williams"])).toBe("Jay. Williams");
    expect(shortName("Josh Allen", ["Joshua Allen"])).toBe("Josh Allen");
  });
  it("ignores the same player spelled differently", () => {
    expect(shortName("A.J. Brown", ["AJ Brown"])).toBe("A. Brown");
  });
});
