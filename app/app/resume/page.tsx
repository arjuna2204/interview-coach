import { ownerRepo } from "@/lib/auth/page-owner";
import { ResumeForm } from "./resume-form";

export default async function ResumePage() {
  const { repo } = await ownerRepo();
  const resume = await repo.getCurrentResume();
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Resume</h1>
      <p className="mb-6 text-sm text-neutral-600 dark:text-neutral-400">
        Emails, phone numbers, addresses and profile links are removed before anything is sent to the model. Re-uploading replaces
        unconfirmed draft stories; confirmed ones stay.
      </p>
      {resume && <p className="mb-4 text-sm">A resume is on file. Uploading another replaces it.</p>}
      <ResumeForm />
    </>
  );
}
