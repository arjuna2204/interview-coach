import { describe, expect, it } from "vitest";
import { redactContactDetails } from "@/lib/ingest/redact";

describe("redactContactDetails", () => {
  it("removes emails, phones, addresses and profile links", () => {
    const input = [
      "Jordan Lee",
      "jordan.lee+jobs@example.co.uk | (415) 555-0134 | +44 20 7946 0958 | 415.555.0199",
      "123 Main Street, Apt 4B, Springfield, IL 62704",
      "Boston, MA 02115",
      "linkedin.com/in/jordan-lee-123 · https://github.com/jlee",
    ].join("\n");
    const { text, counts } = redactContactDetails(input);
    expect(text).toContain("Jordan Lee");
    expect(text).not.toMatch(/example\.co\.uk|555|7946|Main Street|62704|02115|linkedin|github/);
    expect(counts.email).toBe(1);
    expect(counts.phone).toBe(3);
    expect(counts.address).toBe(2);
    expect(counts.url).toBe(2);
  });

  it("keeps years, date ranges, amounts and percentages", () => {
    const input = "Analyst, 2021-2023. Managed a $1,200,000 book; cut errors 35% across 12 desks in 2022.";
    const { text, counts } = redactContactDetails(input);
    expect(text).toBe(input);
    expect(counts.phone).toBe(0);
  });
});
