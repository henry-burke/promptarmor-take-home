// Carry only queue fields. Return destinations are always constructed locally.
export type QueueParams = Record<string, string | string[] | undefined>;
export function queueQuery(query: QueueParams) {
  const result = new URLSearchParams();
  for (const key of ["status", "product", "assignee", "soon", "metric"]) {
    const value = query[key];
    if (typeof value === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(value))
      result.set(key, value);
  }
  if (typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page))
    result.set("page", query.page);
  if (typeof query.q === "string" && query.q.trim())
    result.set("q", query.q.trim().slice(0, 80));
  return result.toString();
}
export function withQueue(
  path: string,
  query: string,
  extra: Record<string, string> = {},
) {
  const params = new URLSearchParams(
    queueQuery(Object.fromEntries(new URLSearchParams(query))),
  );
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return path + (params.size ? "?" + params : "");
}
