import { ownerRepo } from "@/lib/auth/page-owner";
import { JobForm } from "./job-form";

export default async function NewJobPage() {
  await ownerRepo();
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Add a job</h1>
      <p className="mb-6 text-sm text-neutral-600 dark:text-neutral-400">Paste the job description, or give a link to a public posting.</p>
      <JobForm />
    </>
  );
}
