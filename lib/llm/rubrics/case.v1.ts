import type { Rubric } from "./types";

const Q_LEND =
  "A family-owned HVAC distributor, $40M revenue, wants a $6M term loan to buy a competitor. Would you lend to them?";
const Q_CRE = "Walk me through how you'd underwrite a 120-unit multifamily property for acquisition financing.";

export const caseV1: Rubric = {
  id: "case",
  version: "case.v1",
  title: "Case / judgment",
  notes: [
    "In a typed mock, clarifying questions may appear as stated assumptions (\"I'd want to know X; I'll assume Y\"). Credit that as asking.",
    "The candidate does not need the 'right' answer; judge the quality of the process and whether the recommendation follows from it.",
  ],
  criteria: [
    {
      key: "structure",
      name: "Structures the problem",
      description: "Lays out a framework before diving in, covering the main drivers of the decision.",
      anchors: {
        1: "No framework; jumps to a conclusion or lists random points.",
        3: "Some structure, but misses a major branch (e.g., ignores repayment capacity or collateral).",
        5: "A clear, complete framework suited to this decision, stated up front and followed.",
      },
      examples: {
        1: [{ question: Q_LEND, answer: "HVAC is a stable industry, so probably yes.", why: "No framework." }],
        3: [{ question: Q_LEND, answer: "I'd look at their financials and the industry, then decide.", why: "Too broad; misses acquisition-specific risk and structure." }],
        5: [{ question: Q_LEND, answer: "I'd organize it around the 5 Cs, with extra focus on the acquisition: cash flow of the combined business to repay, collateral and guarantees, management's ability to integrate, the terms of the deal, and how the loan would be structured.", why: "Clear, complete and tailored." }],
      },
    },
    {
      key: "clarifying",
      name: "Asks clarifying questions",
      description: "Identifies the missing information that matters and asks for it, or states explicit assumptions.",
      anchors: {
        1: "Asks nothing and assumes silently.",
        3: "Asks generic questions, or ones that wouldn't change the decision.",
        5: "Asks the few questions that would change the answer, and states assumptions where needed.",
      },
      examples: {
        1: [{ question: Q_CRE, answer: "[Proceeds with no questions and invented rents.]", why: "Silent assumptions." }],
        3: [{ question: Q_CRE, answer: "Where is it located? How old is it?", why: "Reasonable but generic." }],
        5: [{ question: Q_CRE, answer: "What's in-place occupancy versus the sponsor's pro forma, and is there a value-add plan? What's the loan request and rate type? I'll assume a 65% LTV ask on a fixed rate unless you tell me otherwise.", why: "Targets the drivers and states assumptions." }],
      },
    },
    {
      key: "numbers",
      name: "Uses numbers and sanity checks",
      description: "Brings rough numbers into the reasoning and checks they make sense.",
      anchors: {
        1: "No numbers, or numbers that make no sense.",
        3: "Some numbers, but no sanity check or a math slip.",
        5: "Uses reasonable numbers, does quick math, and sanity-checks the result.",
      },
      examples: {
        1: [{ question: Q_LEND, answer: "They make a lot of money so the loan is small for them.", why: "No numbers." }],
        3: [{ question: Q_LEND, answer: "At 10% EBITDA margin that's $4M EBITDA, which easily covers $6M.", why: "Confuses EBITDA with debt service capacity." }],
        5: [{ question: Q_LEND, answer: "If margins are around 8%, EBITDA is ~$3.2M; with the target maybe $4.2M combined. A $6M, 5-year amortizing loan at 8% is about $1.46M a year in debt service. After capex and taxes, say $2.5M of cash flow, that's ~1.7x coverage. Total debt to EBITDA around 1.5x if they have no other debt. That seems reasonable for the sector.", why: "Rough numbers, quick math, sanity check." }],
      },
    },
    {
      key: "risks",
      name: "Identifies key risks",
      description: "Names the risks that matter most for this decision and how to mitigate them.",
      anchors: {
        1: "No risks, or only generic ones (\"the economy\").",
        3: "Names relevant risks but no mitigants, or misses the biggest one.",
        5: "Names the top risks for this case and proposes concrete mitigants (covenants, structure, diligence).",
      },
      examples: {
        1: [{ question: Q_LEND, answer: "A recession could hurt them.", why: "Generic." }],
        3: [{ question: Q_LEND, answer: "Integration risk and customer concentration.", why: "Right risks, no mitigants." }],
        5: [{ question: Q_LEND, answer: "Biggest risks: integration (overlapping customers may not stay), key-person dependence on the founder, and seasonality straining working capital. Mitigants: a quality-of-earnings review on the target, a 1.25x fixed-charge covenant, a personal guarantee, and key-person life insurance.", why: "Specific risks with matching mitigants." }],
      },
    },
    {
      key: "recommendation",
      name: "Reaches a clear recommendation",
      description: "Ends with a decision and the conditions attached, which follows from the analysis.",
      anchors: {
        1: "No decision, or one that contradicts the analysis.",
        3: "A decision, but hedged or without conditions.",
        5: "A clear yes/no/yes-if, with the key conditions and the one or two facts that would change it.",
      },
      examples: {
        1: [{ question: Q_LEND, answer: "It depends on a lot of factors.", why: "No decision." }],
        3: [{ question: Q_LEND, answer: "Probably yes, if the numbers work.", why: "Hedged, no conditions." }],
        5: [{ question: Q_LEND, answer: "Yes, conditionally: a 5-year amortizing term loan with a 1.25x FCCR covenant and a personal guarantee, subject to a clean QoE. If the QoE shows the target's EBITDA is under $800K, I'd cut the loan to $4M.", why: "Decision, conditions, and what would change it." }],
      },
    },
  ],
};
