import { createServerClient } from "@supabase/ssr";
import type { cookies } from "next/headers";
import { url, key } from "./config";

export function createClient(store: Awaited<ReturnType<typeof cookies>>) {
  return createServerClient(url!, key!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values) {
            store.set(name, value, options);
          }
        } catch {
          // Server Components have read-only cookies. The proxy persists refreshes.
        }
      },
    },
  });
}
