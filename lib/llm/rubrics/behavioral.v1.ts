import type { Rubric } from "./types";

const Q_TEAM = "Tell me about a time you had to deliver under a tight deadline.";
const Q_CONFLICT = "Tell me about a time you disagreed with a senior colleague.";
const Q_FAIL = "Tell me about a mistake you made at work.";

export const behavioralV1: Rubric = {
  id: "behavioral",
  version: "behavioral.v1",
  title: "Behavioral / fit",
  notes: [
    "Score what the candidate said across the whole exchange, including answers to follow-ups.",
    "Concision: typed answers are compared with spoken length. About 150-300 words is roughly 60-120 seconds spoken. Over about 300 words, flag it; over 450 words, Concision is at most 2.",
    "If the answer does not address the question asked, Relevance is at most 2 and answered_the_question is false.",
  ],
  criteria: [
    {
      key: "structure",
      name: "Structure",
      description: "Clear situation, task, action and result (STAR), in an order the listener can follow, with the result stated.",
      anchors: {
        1: "No discernible structure. Jumps around, or never says what happened in the end.",
        3: "Situation and action are clear, but the task is fuzzy or the result is vague or tacked on.",
        5: "Crisp setup, a clear task, actions in a logical order, and an explicit result. Easy to follow on one listen.",
      },
      examples: {
        1: [
          {
            question: Q_TEAM,
            answer: "We always have deadlines in the rotation. Credit memos are a lot of work and the team is busy, so you just have to push through and it usually works out.",
            why: "Generalities, no specific situation, no result.",
          },
        ],
        3: [
          {
            question: Q_TEAM,
            answer: "In my CRE rotation we had a loan going to committee on Friday and the appraisal came in Wednesday. I rebuilt the cash-flow model and updated the memo. It went to committee on time.",
            why: "Situation and action are clear; task is implicit and the result is thin (what happened at committee, what was at stake).",
          },
        ],
        5: [
          {
            question: Q_TEAM,
            answer: "In my CRE rotation, a $14M refinance was set for Friday's credit committee, and the appraisal arrived Wednesday with a value 8% below the sponsor's estimate. My job was to re-underwrite it in two days. I re-ran the cash-flow model at the new value, which pushed LTV from 62% to 68%, re-tested DSCR under a 100bp rate shock, and drafted a structure change with a $1M paydown. Committee approved it Friday with the paydown as a condition.",
            why: "Every STAR element is present and in order; the result is explicit.",
          },
        ],
      },
    },
    {
      key: "specificity",
      name: "Specificity",
      description: "Concrete details: numbers, names of tools or deliverables, scale, timeframes.",
      anchors: {
        1: "Abstract or hypothetical. No numbers, no names, could be anyone's story.",
        3: "Some concrete details (a tool, a deliverable) but no measures of scale or impact.",
        5: "Specific throughout: amounts, percentages, timeframes, named tools or deliverables, and the scale of the stakes.",
      },
      examples: {
        1: [
          {
            question: Q_CONFLICT,
            answer: "I'd say I'm someone who speaks up when I disagree, but respectfully. Usually we talk it through and find a middle ground.",
            why: "Hypothetical self-description, no actual instance.",
          },
        ],
        3: [
          {
            question: Q_CONFLICT,
            answer: "A VP wanted to use last year's comps for a valuation. I thought some were outdated, so I pulled newer ones in FactSet and we ended up using a mix.",
            why: "Names a tool and a deliverable, but no sense of how outdated, how much it moved the number, or why it mattered.",
          },
        ],
        5: [
          {
            question: Q_CONFLICT,
            answer: "A VP wanted to reuse last year's comp set for a regional bank valuation. Three of the eight comps had since been acquired, so I rebuilt the set in FactSet with five current peers. Median P/TBV moved from 1.4x to 1.1x, which cut the implied value by about $40M. I brought both versions to him with the deal dates.",
            why: "Numbers, tool, scale of impact and timeframe are all concrete.",
          },
        ],
      },
    },
    {
      key: "ownership",
      name: "Ownership",
      description: "The candidate's own role is clear. Uses \"I\" for their actions and is honest about what the team did.",
      anchors: {
        1: "All \"we\" or passive voice; impossible to tell what the candidate personally did.",
        3: "Some personal actions are clear, but key parts are \"we\" and the candidate's contribution is blurred.",
        5: "Clear, specific \"I\" statements for the candidate's decisions and actions, with credit to others where due.",
      },
      examples: {
        1: [
          {
            question: Q_TEAM,
            answer: "We had a big data migration for the governance team. We split up the work, we built the dashboards, and we got it done before the audit.",
            why: "Only \"we\"; no individual role.",
          },
        ],
        3: [
          {
            question: Q_TEAM,
            answer: "We had a data migration before an audit. I helped with the dashboards and we tested everything as a team, then we delivered it on time.",
            why: "\"Helped with\" is vague; most of the work is attributed to the group.",
          },
        ],
        5: [
          {
            question: Q_TEAM,
            answer: "Our team of four had to migrate lineage data before an audit. I owned the PowerBI layer: I wrote the SQL views for 12 reports, set up the row-level checks, and ran reconciliation against the old system. Two teammates handled the source extracts.",
            why: "Clear personal scope, with credit to teammates.",
          },
        ],
      },
    },
    {
      key: "relevance",
      name: "Relevance",
      description: "The story fits the competency the question asks about and is relevant to this role.",
      anchors: {
        1: "Answers a different question, or the story shows nothing about the competency asked.",
        3: "Related to the competency, but the link is weak or left for the interviewer to infer.",
        5: "Directly shows the competency asked, and the candidate makes the link to the role explicit or obvious.",
      },
      examples: {
        1: [
          {
            question: Q_FAIL,
            answer: "One of my biggest accomplishments was leading the investment club, where we grew the portfolio 12% in a year.",
            why: "Asked for a mistake; gave an achievement.",
          },
        ],
        3: [
          {
            question: Q_FAIL,
            answer: "I once missed that a borrower's tax return was a year old. My manager caught it and I fixed it.",
            why: "Is a mistake, but no detail on impact or what the candidate learned; link to the role is implicit.",
          },
        ],
        5: [
          {
            question: Q_FAIL,
            answer: "On a C&I renewal I spread the borrower's financials from a tax return that turned out to be two years old. My manager caught it before committee, but it would have overstated EBITDA by about 15%. I re-spread it that night and since then I check the filing date against the file checklist before I spread anything. That's the kind of control that matters in underwriting.",
            why: "A real mistake, owned, with impact and a fix, tied to the role.",
          },
        ],
      },
    },
    {
      key: "concision",
      name: "Concision",
      description: "Says what is needed without padding. Roughly 60-120 seconds spoken (about 150-300 words typed).",
      anchors: {
        1: "Rambling or padded well past two minutes, or so short there is nothing to evaluate.",
        3: "Somewhat long or includes tangents, but the core story comes through.",
        5: "Tight. Every sentence adds something; fits comfortably in about 90 seconds.",
      },
      examples: {
        1: [
          {
            question: Q_TEAM,
            answer: "Sure. So, to give some background, I'm in a rotational program, and the program has five rotations, and the first one was capital markets, which was really interesting because... [continues for 600 words of background before the deadline is mentioned]",
            why: "Long preamble; the actual story is buried.",
          },
        ],
        3: [
          {
            question: Q_TEAM,
            answer: "[About 380 words] A clear deadline story, but with a long paragraph on how the rotation program is structured before getting to it.",
            why: "Story is there, but it runs long with a tangent.",
          },
        ],
        5: [
          {
            question: Q_TEAM,
            answer: "[About 180 words] The CRE refinance story: setup in one sentence, two sentences of actions with numbers, one sentence of result, one of reflection.",
            why: "Complete and tight.",
          },
        ],
      },
    },
    {
      key: "reflection",
      name: "Reflection",
      description: "Says what was learned, what would be done differently, or how the experience changed the candidate's approach.",
      anchors: {
        1: "No reflection, or a cliché (\"I learned teamwork is important\").",
        3: "A real takeaway, but generic or not tied to later behavior.",
        5: "A specific lesson, and evidence it changed how the candidate works.",
      },
      examples: {
        1: [
          {
            question: Q_CONFLICT,
            answer: "...and in the end it worked out. I learned that communication is key.",
            why: "Cliché with no specifics.",
          },
        ],
        3: [
          {
            question: Q_CONFLICT,
            answer: "...I learned to bring data when I disagree with someone senior, rather than just my opinion.",
            why: "Real but generic; no sign it changed behavior.",
          },
        ],
        5: [
          {
            question: Q_CONFLICT,
            answer: "...What I took from it: I now build the alternative before raising the disagreement. On my next valuation I brought both comp sets to the first review, and the MD picked mine in ten minutes instead of a week of back-and-forth.",
            why: "Specific lesson plus evidence it changed behavior.",
          },
        ],
      },
    },
  ],
};
