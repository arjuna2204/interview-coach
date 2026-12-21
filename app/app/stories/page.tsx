import { ownerRepo } from "@/lib/auth/page-owner";
import { Empty } from "../_components/ui";
import { StoryEditor } from "./story-editor";

export default async function StoriesPage() {
  const { repo } = await ownerRepo();
  const stories = await repo.listStories();
  const unverified = stories.filter((s) => !s.verified);
  const verified = stories.filter((s) => s.verified);

  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Story bank</h1>
      <p className="mb-6 text-sm text-neutral-600 dark:text-neutral-400">
        Drafts come from your resume facts. Fill in the highlighted <code>[ADD …]</code> gaps with what really happened, then mark the story
        confirmed. Only confirmed stories are used in rewrites.
      </p>
      <h2 className="mb-3 text-lg font-semibold">To confirm ({unverified.length})</h2>
      <div className="mb-8 space-y-4">
        {unverified.length ? unverified.map((s) => <StoryEditor key={s.id} story={s} />) : <Empty>Nothing waiting.</Empty>}
      </div>
      <h2 className="mb-3 text-lg font-semibold">Confirmed ({verified.length})</h2>
      <div className="mb-8 space-y-4">
        {verified.length ? verified.map((s) => <StoryEditor key={s.id} story={s} />) : <Empty>No confirmed stories yet.</Empty>}
      </div>
      <h2 className="mb-3 text-lg font-semibold">Write a new story</h2>
      <StoryEditor story={null} />
    </>
  );
}
