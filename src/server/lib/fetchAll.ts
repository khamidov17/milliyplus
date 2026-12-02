/**
 * PostgREST caps any unranged select at its configured max-rows (1000 on
 * this project's Supabase instance) — confirmed live: a plain
 * `questions?select=topic_id` against a 37k-row table came back as
 * `content-range: 0-999/37012`, HTTP 206. Any query that can plausibly
 * return more than that MUST paginate via `.range()` or it silently
 * truncates — no error, just wrong (small) results. This loops a
 * freshly-built query per page until a page comes back short of pageSize.
 *
 * `buildQuery` must construct the full filter chain from scratch each call
 * (not close over a single shared builder) — supabase-js query builders are
 * one-shot once awaited.
 */
/**
 * `T` is the row shape the caller wants back. It is deliberately NOT tied to
 * the builder's own row type: callers pass the narrowed `*Row` interfaces from
 * mappers.ts, which refine `Json` columns (options, sub_parts, topic_breakdown)
 * into their real shapes. TypeScript cannot verify that refinement, so the
 * page's rows are converted through `unknown` here rather than forcing every
 * call site to cast.
 */
export async function fetchAllRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
  pageSize = 1000
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await buildQuery(offset, offset + pageSize - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}
