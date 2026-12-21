import { describe, expect, it } from "vitest";
import { extractNumbers, findPlaceholders, quoteAppearsIn, unsupportedNumbers, wordCount } from "@/lib/core/grounding";
import { updateCompetency } from "@/lib/core/competency";

describe("quoteAppearsIn", () => {
  const src = "I rebuilt the model in two weeks — and cut the close from 5 days to 3. Then I trained “the team”.";
  it("matches verbatim and normalised text", () => {
    expect(quoteAppearsIn("rebuilt the model in two weeks", src)).toBe(true);
    expect(quoteAppearsIn("I REBUILT the   model", src)).toBe(true);
    expect(quoteAppearsIn('trained "the team"', src)).toBe(true);
    expect(quoteAppearsIn("- and cut the close", src)).toBe(true);
  });
  it("accepts ellipsis-joined pieces in order only", () => {
    expect(quoteAppearsIn("rebuilt the model ... trained", src)).toBe(true);
    expect(quoteAppearsIn("trained ... rebuilt the model", src)).toBe(false);
  });
  it("rejects invented or empty quotes", () => {
    expect(quoteAppearsIn("cut the close by 80%", src)).toBe(false);
    expect(quoteAppearsIn("", src)).toBe(false);
    expect(quoteAppearsIn("...", src)).toBe(false);
  });
});

describe("numbers", () => {
  it("canonicalises amounts and ignores placeholders", () => {
    expect(extractNumbers("$1,200,000 and 15.0% and 3x [ADD METRIC: 40%]")).toEqual(["1200000", "15", "3"]);
  });
  it("flags numbers not in sources, ignoring list labels", () => {
    expect(unsupportedNumbers("1. Cut costs by 12%\n2. Saved $40k", ["cut costs 12%"])).toEqual(["40"]);
    expect(unsupportedNumbers("Saved 3 hours a week", ["saved 3 hours weekly"])).toEqual([]);
  });
  it("finds placeholders", () => {
    expect(findPlaceholders("I did [ADD: what] and got [ADD METRIC: result].")).toEqual(["[ADD: what]", "[ADD METRIC: result]"]);
  });
  it("counts words", () => {
    expect(wordCount("  one two\nthree ")).toBe(3);
    expect(wordCount("")).toBe(0);
  });
});

describe("updateCompetency (EWMA)", () => {
  it("first observation sets the score; later ones move it by alpha", () => {
    const a = updateCompetency(undefined, "teamwork", 2);
    expect(a).toEqual({ competency: "teamwork", rollingScore: 2, nObservations: 1 });
    const b = updateCompetency(a, "teamwork", 5);
    expect(b.rollingScore).toBe(2.9);
    expect(b.nObservations).toBe(2);
  });
  it("rejects out-of-range scores", () => {
    expect(() => updateCompetency(undefined, "x", 0)).toThrow(RangeError);
    expect(() => updateCompetency(undefined, "x", 6)).toThrow(RangeError);
  });
});
