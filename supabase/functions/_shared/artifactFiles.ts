// Delete every artifact file in one account's storage folder. Shared by the
// app and the delete-account function. Plain TypeScript with no Deno APIs.

interface Result {
  error: { message: string } | null
}

/** The part of a Supabase storage bucket this needs. */
export interface FileBucket {
  list(
    folder: string,
    options: { limit: number; offset: number },
  ): PromiseLike<Result & { data: { name: string }[] | null }>
  remove(paths: string[]): PromiseLike<Result>
}

/** Storage lists (100 by default) and removes at most 1000 files a call. */
const PAGE = 1000

/** Throws when a file couldn't be listed or removed. */
export async function removeArtifactFiles(bucket: FileBucket, userId: string): Promise<void> {
  // Listed in full before anything goes, so removing can't shift the pages.
  const paths: string[] = []
  for (;;) {
    const { data, error } = await bucket.list(userId, { limit: PAGE, offset: paths.length })
    if (error) throw new Error(error.message)
    paths.push(...(data ?? []).map((f) => `${userId}/${f.name}`))
    if ((data ?? []).length < PAGE) break
  }
  for (let i = 0; i < paths.length; i += PAGE) {
    const { error } = await bucket.remove(paths.slice(i, i + PAGE))
    if (error) throw new Error(error.message)
  }
}
