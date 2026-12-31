import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { url, key } from "./config";

export async function updateSession(request: NextRequest) {
  if (process.env.DEMO_ENABLED === "true")
    return NextResponse.next({ request });
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url!, key!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value);
        const next = NextResponse.next({ request });
        for (const cookie of response.cookies.getAll())
          next.cookies.set(cookie);
        for (const { name, value, options } of values)
          next.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers))
          next.headers.set(name, value);
        response = next;
      },
    },
  });
  await supabase.auth.getClaims();
  return response;
}
