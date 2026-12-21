import type { Rubric } from "./types";

const Q_DEP = "Walk me through how a $10 increase in depreciation flows through the three statements.";
const Q_DSCR = "How would you calculate DSCR for a commercial real estate loan, and what would worry you about a 1.15x?";
const Q_SQL = "How would you find the second-highest loan balance per branch in SQL?";

export const technicalV1: Rubric = {
  id: "technical",
  version: "technical.v1",
  title: "Technical (finance and analytics)",
  notes: [
    "Correctness dominates: a fluent but wrong answer cannot score above 2 on Correctness, and Overall cannot exceed 3.",
    "Assume a 40% tax rate in accounting questions unless the candidate states another; any stated, consistent rate is fine.",
    "If the interviewer followed up, Handles follow-ups reflects those answers. If there were no follow-ups, judge whether the candidate anticipated obvious edge cases.",
  ],
  criteria: [
    {
      key: "correctness",
      name: "Correctness",
      description: "The answer is right: numbers, directions of change, definitions and conclusions.",
      anchors: {
        1: "Wrong on the core point, or confuses basic concepts.",
        3: "Core idea right, but with a material error or omission (a missed line item, a sign error, a wrong edge).",
        5: "Fully correct, including the details an expert would check.",
      },
      examples: {
        1: [{ question: Q_DEP, answer: "Depreciation goes up so net income goes up by $10 because it's a non-cash expense, and cash goes up too.", why: "Direction of net income is wrong." }],
        3: [{ question: Q_DEP, answer: "Net income falls by $6. On the cash flow statement you add back $10, so cash is up $4. On the balance sheet PP&E is down $10.", why: "Income and cash flow right, but the balance sheet doesn't balance: missed that retained earnings fall $6 (assets -$6 net, equity -$6)." }],
        5: [{ question: Q_DEP, answer: "Pre-tax income falls $10, net income falls $6 at 40% tax. Cash from operations: net income -$6, add back $10, so cash +$4. Balance sheet: cash +$4, PP&E -$10, so assets -$6; retained earnings -$6, so it balances.", why: "Every statement correct and balanced." }],
      },
    },
    {
      key: "reasoning",
      name: "Reasoning shown",
      description: "Shows the steps, so the interviewer can follow and check the logic rather than just hearing an answer.",
      anchors: {
        1: "States a conclusion with no steps, or the steps don't connect.",
        3: "Some steps shown, but jumps over key links.",
        5: "Walks through the logic step by step in a sensible order.",
      },
      examples: {
        1: [{ question: Q_DSCR, answer: "1.15x is too low, I wouldn't do it.", why: "No calculation or reasoning." }],
        3: [{ question: Q_DSCR, answer: "DSCR is NOI over debt service. 1.15x is below most banks' 1.25x minimum, so it's risky.", why: "Right formula, but doesn't reason about what drives the cushion or what to check." }],
        5: [{ question: Q_DSCR, answer: "DSCR is NOI divided by annual principal and interest. At 1.15x, NOI only has to fall about 13% before the property can't cover debt service. So I'd check how NOI was built: in-place versus pro forma rents, vacancy and expense assumptions, lease rollover in the next two years, and whether the rate is fixed. Then I'd run DSCR at a higher rate and a vacancy shock.", why: "Formula, the meaning of the cushion, and a logical sequence of checks." }],
      },
    },
    {
      key: "precision",
      name: "Precision of terms",
      description: "Uses technical terms correctly and specifically.",
      anchors: {
        1: "Misuses key terms or uses vague words where a precise term exists.",
        3: "Mostly correct terms, with a slip or some vagueness.",
        5: "Terms used precisely and naturally (e.g., NOI vs EBITDA, ROW_NUMBER vs DENSE_RANK).",
      },
      examples: {
        1: [{ question: Q_DSCR, answer: "You take the profit of the building and divide it by the loan amount.", why: "\"Profit\" and \"loan amount\" are wrong terms; that's closer to debt yield." }],
        3: [{ question: Q_DSCR, answer: "Divide net income from the property by the debt payments.", why: "\"Net income\" instead of NOI; close but imprecise." }],
        5: [{ question: Q_DSCR, answer: "NOI over annual debt service, meaning principal plus interest; for an interest-only period I'd also look at it on an amortizing basis.", why: "Precise terms, including the IO distinction." }],
      },
    },
    {
      key: "edge_cases",
      name: "Handles follow-ups and edge cases",
      description: "Answers follow-up questions well and spots the edge cases that change the answer.",
      anchors: {
        1: "Stuck or wrong when pushed; ignores obvious edge cases.",
        3: "Handles a follow-up partly, or names an edge case without dealing with it.",
        5: "Handles follow-ups cleanly and raises the important edge cases unprompted.",
      },
      examples: {
        1: [{ question: Q_SQL, answer: "SELECT MAX(balance) FROM loans WHERE balance < (SELECT MAX(balance) FROM loans). [Follow-up: per branch?] I'm not sure.", why: "Not per branch, and stuck on the follow-up." }],
        3: [{ question: Q_SQL, answer: "Use ROW_NUMBER() OVER (PARTITION BY branch ORDER BY balance DESC) and take row 2.", why: "Works per branch but misses ties (two loans with the same top balance)." }],
        5: [{ question: Q_SQL, answer: "DENSE_RANK() OVER (PARTITION BY branch_id ORDER BY balance DESC), filter rank = 2. I'd use DENSE_RANK so ties at the top don't hide the true second-highest, and branches with one loan just return nothing, which I'd confirm is the intended behavior.", why: "Correct, handles ties and the single-loan branch." }],
      },
    },
    {
      key: "communication",
      name: "Communicates clearly",
      description: "Pitched at the interviewer's level: organized, not too terse, not lecturing.",
      anchors: {
        1: "Hard to follow, or so terse the interviewer must drag the answer out.",
        3: "Understandable but disorganized or slightly over- or under-explained.",
        5: "Clear, organized, and at the right level of detail.",
      },
      examples: {
        1: [{ question: Q_DEP, answer: "NI down, CFO up add-back, PP&E down... it balances.", why: "Telegraphic; the listener has to reconstruct it." }],
        3: [{ question: Q_DEP, answer: "So, depreciation, right, it's non-cash, so first the income statement... actually let me start with cash... [eventually correct]", why: "Gets there, but disorganized." }],
        5: [{ question: Q_DEP, answer: "I'll go statement by statement: income statement, then cash flow, then the balance sheet check. [then a clean walk-through]", why: "Signposted and orderly." }],
      },
    },
  ],
};
