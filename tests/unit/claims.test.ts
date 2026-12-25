import { describe, expect, it } from "vitest";
import { applyClaimEdits } from "@/lib/core/claims";

const draft = (rewrite: string, placeholders: { text: string; what_is_needed: string }[] = []) => ({ rewrite, used_fact_ids: [], placeholders });
const edit = (quote: string, replacement: string) => ({ quote, problem: "p", replacement, placeholders: [] });

const answer = "I set up a check-in and we sort of caught up.";

describe("applyClaimEdits", () => {
  it("leaves a clean rewrite alone", () => {
    const d = draft("I fixed it.\n\nThen I sent it.");
    expect(applyClaimEdits(d, [], answer)).toEqual({ result: d, problems: [] });
  });

  it("trims part of a sentence and keeps the paragraph breaks", () => {
    const d = draft("I set up a check-in so we could catch blockers early.\n\nWe caught up.");
    const { result, problems } = applyClaimEdits(d, [edit("I set up a check-in so we could catch blockers early.", "I set up a check-in.")], answer);
    expect(problems).toEqual([]);
    expect(result.rewrite).toBe("I set up a check-in.\n\nWe caught up.");
  });

  it("lets an edit restore the candidate's own words, but no others", () => {
    const d = draft("After that we caught up.");
    expect(applyClaimEdits(d, [edit(d.rewrite, "After that we sort of caught up.")], answer)).toMatchObject({
      problems: [],
      result: { rewrite: "After that we sort of caught up." },
    });
    expect(applyClaimEdits(d, [edit(d.rewrite, "After that we nearly caught up.")], answer).problems).toHaveLength(1);
  });

  it("drops a placeholder from the list when its sentence is removed", () => {
    const d = draft("I fixed it. It saved [ADD: hours].", [{ text: "[ADD: hours]", what_is_needed: "Hours" }]);
    expect(applyClaimEdits(d, [edit("It saved [ADD: hours].", "")], answer).result.placeholders).toEqual([]);
  });

  it("rejects bad edits", () => {
    const d = draft("I fixed it. We sent it. I fixed it.");
    const problems = (...e: ReturnType<typeof edit>[]) => applyClaimEdits(d, e, answer).problems.join(" | ");
    expect(problems(edit("I never said this.", ""))).toMatch(/not copied exactly/);
    expect(problems(edit("I fixed it.", ""))).toMatch(/more than once/);
    expect(problems(edit("We sent it.", "We sent it because clients asked."))).toMatch(/because clients asked/);
    expect(problems(edit("We sent it.", "We sent it [ADD: when]."))).toMatch(/missing from the placeholders list/);
    expect(problems(edit("We sent it.", ""), edit("sent it", ""))).toMatch(/overlap/);
    expect(problems(edit(d.rewrite, ""))).toMatch(/whole rewrite/);
  });
});
