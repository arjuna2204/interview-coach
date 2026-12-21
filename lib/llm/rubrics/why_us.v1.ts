import type { Rubric } from "./types";

const Q = "Why do you want to work here, in this role?";

export const whyUsV1: Rubric = {
  id: "why_us",
  version: "why_us.v1",
  title: "Why us / why this role",
  notes: [
    "Company-specific claims must be plausible for the named company. Do not reward facts you cannot verify from the provided context, and do not penalise the candidate for facts you simply do not know.",
    "An answer that would work unchanged for any firm scores at most 2 on Company-specific and Credible.",
  ],
  criteria: [
    {
      key: "company_specific",
      name: "Specific to the company",
      description: "Refers to things particular to this firm: its business mix, strategy, clients, recent developments, culture as evidenced.",
      anchors: {
        1: "Generic; would fit any firm (\"great culture\", \"industry leader\").",
        3: "One real specific about the firm, but surface-level (a well-known headline).",
        5: "Several specifics that show real research, tied to why they matter to the candidate.",
      },
      examples: {
        1: [{ question: Q, answer: "You're a leading bank with a great culture and lots of growth opportunities.", why: "Fits any firm." }],
        3: [{ question: Q, answer: "You're one of the biggest middle-market lenders, and I want to do middle-market credit.", why: "One real point, but shallow." }],
        5: [{ question: Q, answer: "Your sponsor-finance group has grown its middle-market book while staying senior-secured, and your last earnings call talked about building out an in-house portfolio analytics team. That combination of credit discipline and investment in data is exactly where I want to be.", why: "Researched specifics, tied to motivation." }],
      },
    },
    {
      key: "ties_to_background",
      name: "Ties to own background",
      description: "Connects the firm and role to the candidate's actual experience and skills.",
      anchors: {
        1: "No link to the candidate's experience.",
        3: "Mentions background, but the link to this role is loose.",
        5: "Draws a clear line from specific past experience to what this role needs.",
      },
      examples: {
        1: [{ question: Q, answer: "I've always been passionate about finance.", why: "No concrete link." }],
        3: [{ question: Q, answer: "I studied finance and analytics, so this role is a good fit.", why: "Loose link." }],
        5: [{ question: Q, answer: "In my C&I rotation I spread financials and wrote credit memos, and in data governance I built PowerBI monitoring for the loan book. This role combines underwriting with portfolio analytics, which is exactly those two pieces.", why: "Specific experience mapped to role needs." }],
      },
    },
    {
      key: "credible",
      name: "Credible and not generic",
      description: "Sounds genuine and considered; avoids clichés and flattery; motivation is believable.",
      anchors: {
        1: "Clichés, flattery, or motivations that don't hold together.",
        3: "Sincere but leans on stock phrases.",
        5: "Specific, honest reasons that hold together and sound like this candidate.",
      },
      examples: {
        1: [{ question: Q, answer: "It's my dream company and I'm passionate about making an impact.", why: "Clichés." }],
        3: [{ question: Q, answer: "I'm really excited about the learning opportunities and the people I've met.", why: "Sincere but stock." }],
        5: [{ question: Q, answer: "Honestly, the deciding factor was talking to two of your analysts: both described getting real credit decisions in year one. That's what I want, and it's not what I'd get at a larger bank.", why: "Specific, honest, believable." }],
      },
    },
    {
      key: "forward_looking",
      name: "Forward-looking",
      description: "Shows what the candidate wants to contribute and build toward, not only what they want to get.",
      anchors: {
        1: "Only about what the firm can give the candidate, or no view of the future.",
        3: "Some sense of direction, but vague.",
        5: "A clear picture of what they will contribute early and where they want to grow.",
      },
      examples: {
        1: [{ question: Q, answer: "I want to learn a lot and get good training.", why: "Only taking." }],
        3: [{ question: Q, answer: "I see myself growing here long term.", why: "Vague." }],
        5: [{ question: Q, answer: "In the first year I can take spreading and monitoring off the team's plate quickly because I've done both; longer term I want to be the person on the team who can underwrite a deal and also build the model that monitors it.", why: "Concrete contribution and direction." }],
      },
    },
  ],
};
