import { BASE_PATH } from "@/lib/paths";

/** Client-side helpers for the app's own API (paths include the basePath). */
export function apiPath(p: string) {
  return `${BASE_PATH}/api${p}`;
}

export async function readError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return body?.error?.message ?? `Request failed (${res.status}).`;
  } catch {
    return `Request failed (${res.status}).`;
  }
}

export async function postJson<T>(p: string, body: unknown): Promise<T> {
  const res = await fetch(apiPath(p), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json() as Promise<T>;
}
