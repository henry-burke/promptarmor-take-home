import "server-only";
import { createClient as supabase } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { url, key } from "@/utils/supabase/config";
import { identity } from "./demo-session";
import { demoOrg } from "./limits";
import { demoLogin } from "./demo-login";

type Profile = { id: string; role: string; organizationId: string };
type Access = { token: string; until: number };
// Only the two fixed, public demo profiles share server-side Storage access.
// No refresh tokens, passwords or Supabase user sessions go to the browser.
const cache = new Map<string, Promise<Access | null>>();

async function authorize(user: Profile, email: string): Promise<Access | null> {
  const password = process.env["DEMO_" + user.role + "_PASSWORD"];
  if (!password || !url || !key) return null;
  let status = 0;
  const client = supabase(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: async (input, init) => {
        const res = await fetch(input, init);
        status = res.status;
        return res;
      },
    },
  });
  let access: Access | null = null;
  const result = await demoLogin(async () => {
    status = 0;
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (data.session?.expires_at && data.user?.id === user.id) {
      access = {
        token: data.session.access_token,
        until: (data.session.expires_at - 90) * 1000,
      };
    }
    return {
      data,
      error: error && {
        name: error.name,
        code: error.code,
        status: error.status || status,
      },
    };
  }, crypto.randomUUID());
  if (result.id !== user.id) return null;
  return access;
}
export async function assetStorage(user: Profile) {
  if (user.organizationId !== demoOrg)
    return createClient(await cookies()).storage.from("campaign-assets");
  const profile = identity(user.role);
  if (!profile || profile.id !== user.id || !url || !key) return null;
  let pending = cache.get(user.id);
  if (pending) {
    const prior = await pending;
    if (prior && prior.until <= Date.now() && cache.get(user.id) === pending)
      cache.delete(user.id);
  }
  pending = cache.get(user.id);
  if (!pending) {
    pending = authorize(user, profile.email).catch(() => null);
    cache.set(user.id, pending);
    const entry = pending;
    void pending.then((value) => {
      if (!value)
        setTimeout(() => {
          if (cache.get(user.id) === entry) cache.delete(user.id);
        }, 60000).unref();
    });
  }
  const access = await pending;
  if (!access || access.until <= Date.now()) return null;
  return supabase(url, key, {
    accessToken: async () => access.token,
  }).storage.from("campaign-assets");
}
