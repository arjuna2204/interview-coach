import { describe, expect, it } from "vitest";
import { joinSpeech, speechErrorMessage } from "@/lib/client/speech";

describe("joinSpeech", () => {
  it("capitalises the first phrase of an empty answer", () => {
    expect(joinSpeech("", "in my second rotation")).toBe("In my second rotation");
  });

  it("continues a sentence with a space and no capital", () => {
    expect(joinSpeech("In my second rotation", " I owned the forecast")).toBe(
      "In my second rotation I owned the forecast",
    );
  });

  it("capitalises after a full stop, question or exclamation mark", () => {
    expect(joinSpeech("That was the goal.", "the result")).toBe("That was the goal. The result");
    expect(joinSpeech("Why?", "because")).toBe("Why? Because");
  });

  it("ignores empty or whitespace-only phrases", () => {
    expect(joinSpeech("Typed text", "   ")).toBe("Typed text");
  });

  it("collapses extra whitespace and trailing spaces", () => {
    expect(joinSpeech("Typed text   ", "  more   words ")).toBe("Typed text more words");
  });

  it("starts straight after a newline the candidate typed", () => {
    expect(joinSpeech("First point.\n", "second point")).toBe("First point.\nSecond point");
  });
});

describe("speechErrorMessage", () => {
  it("ignores silence and deliberate aborts", () => {
    expect(speechErrorMessage("no-speech")).toBeNull();
    expect(speechErrorMessage("aborted")).toBeNull();
  });

  it("explains a blocked microphone", () => {
    expect(speechErrorMessage("not-allowed")).toMatch(/blocked/i);
  });

  it("has a fallback for unknown codes", () => {
    expect(speechErrorMessage("something-new")).toMatch(/type your answer/i);
  });
});
