import Link from "next/link";
import { WithPlaceholders } from "./app/_components/ui";

// The full portfolio landing page is Phase 4. The comparison below must stay
// true to the code: scoring in lib/core/grading.ts, limits in
// lib/core/interview/machine.ts, tracking in lib/core/competency.ts.
const DIFFERENCES = [
  {
    title: "It runs the interview",
    chat: "You write the prompt, keep it in character, and decide when you're finished.",
    coach:
      "You get up to six questions built from the job description and your résumé, with at most two follow-ups each and a timer on every answer. Feedback waits until the end.",
  },
  {
    title: "It scores you on a fixed scale",
    chat: "“How was that?” often gets you encouragement, and the standard can shift from one chat to the next.",
    coach:
      "A separate grader compares each answer with written examples of a 1, a 3 and a 5. It has to quote your own words for every score, and it's told that most first attempts earn a 2 or 3.",
  },
  {
    title: "It won't make up your experience",
    chat: "Ask for a stronger answer and you may get a number you never said, which you then have to defend in the room.",
    coach:
      "Every rewrite is checked against your answer, your résumé and your saved stories. Claims it can't trace back to you are cut or left as marked gaps for you to fill in.",
  },
  {
    title: "It keeps track of your progress",
    chat: "You usually have to piece together how you're doing from old conversations.",
    coach:
      "Each session updates a running score for every skill, so you can see what to practice next. Your best stories are saved and reused.",
  },
];

const muted = "text-neutral-600 dark:text-neutral-400";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-16 px-6 py-16 sm:py-24">
      <header className="flex max-w-2xl flex-col gap-6">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">AI Interview Coach</h1>
        <p className="text-lg text-neutral-700 dark:text-neutral-300">
          Mock interviews for finance and analytics roles. Answer out loud or by typing, get scored against a
          fixed standard, and see a stronger version built only from what you&apos;ve actually done.
        </p>
        <div className="flex flex-wrap gap-4">
          <Link
            href="/demo"
            className="rounded bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-white dark:text-neutral-900"
          >
            Try the demo
          </Link>
          <Link
            href="/app"
            className="rounded border border-neutral-400 px-4 py-2 font-medium dark:border-neutral-600"
          >
            Owner sign-in
          </Link>
        </div>
        <p className={`text-sm ${muted}`}>The public demo is still being built.</p>
      </header>

      <section aria-labelledby="why" className="flex flex-col gap-8">
        <div className="flex max-w-2xl flex-col gap-3">
          <h2 id="why" className="text-2xl font-semibold tracking-tight">
            Why not just use an AI chat?
          </h2>
          <p className="text-neutral-700 dark:text-neutral-300">
            You can paste a job description into a chat and ask for practice questions. For a quick warm-up,
            that&apos;s enough. This is for when you want to practice repeatedly and know whether you&apos;re
            getting better.
          </p>
        </div>

        <div className="border-b border-neutral-200 dark:border-neutral-800">
          {DIFFERENCES.map((d) => (
            <div
              key={d.title}
              className="grid gap-x-8 gap-y-4 border-t border-neutral-200 py-6 sm:grid-cols-2 dark:border-neutral-800"
            >
              <h3 className="font-semibold sm:col-span-2">{d.title}</h3>
              <div>
                <p className={`mb-1 text-sm ${muted}`}>A typical AI chat</p>
                <p className={muted}>{d.chat}</p>
              </div>
              <div>
                <p className={`mb-1 text-sm ${muted}`}>This coach</p>
                <p>{d.coach}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="example" className="flex max-w-2xl flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 id="example" className="text-2xl font-semibold tracking-tight">
            What the feedback looks like
          </h2>
          <p className={`text-sm ${muted}`}>An illustration with a made-up candidate, showing one of the scored criteria.</p>
        </div>
        <dl className="flex flex-col gap-5">
          <div>
            <dt className={`mb-1 text-sm ${muted}`}>The answer</dt>
            <dd>
              “A VP wanted to use last year&apos;s comps for a valuation. I thought some were outdated, so I pulled
              newer ones in FactSet and we ended up using a mix.”
            </dd>
          </div>
          <div>
            <dt className={`mb-1 text-sm ${muted}`}>Specificity: 3 out of 5</dt>
            <dd>
              Based on “I pulled newer ones in FactSet”. It names a tool and a deliverable, but not how outdated the
              comps were or how much the valuation moved.
            </dd>
          </div>
          <div>
            <dt className={`mb-1 text-sm ${muted}`}>The rewrite</dt>
            <dd>
              <WithPlaceholders text="“A VP wanted to use last year's comps for a valuation. I thought [ADD: how many] were outdated, so I pulled newer ones in FactSet. Using a mix of the two moved the valuation by [ADD METRIC: change in value].”" />
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
