"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { db } from "@/lib/server/access";
import { allowed, demoOrg } from "@/lib/server/limits";

import { throttleLogin } from "@/lib/server/sign-in";
export async function personalLogin(form: FormData) {
  if (process.env.DEMO_ENABLED === "true") redirect("/login");
  await throttleLogin();
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") ?? "");
  if (
    !email ||
    email.length > 254 ||
    !password ||
    password.length > 1024 ||
    !(await allowed(db(), "identity", email, 8))
  )
    redirect("/login?error=login");
  const auth = createClient(await cookies()).auth;
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error || !data.user) redirect("/login?error=login");
  if (
    !(await db().user.findFirst({
      where: {
        id: data.user.id,
        active: true,
        organizationId: { not: demoOrg },
      },
    }))
  ) {
    await auth.signOut({ scope: "local" });
    redirect("/login?error=access");
  }
  redirect("/verify");
}

export async function verify(form: FormData) {
  if (process.env.DEMO_ENABLED === "true") redirect("/login");
  const auth = createClient(await cookies()).auth;
  const {
    data: { user },
  } = await auth.getUser();
  if (!user) redirect("/login");
  if (!(await allowed(db(), "otp", user.id, 6)))
    redirect("/verify?error=limit");
  const factorId = String(form.get("factorId"));
  const code = String(form.get("code"));
  if (
    !/^\d{6}$/.test(code) ||
    !user.factors?.some((f) => f.id === factorId && f.factor_type === "totp")
  )
    redirect("/verify?error=code");
  const { error } = await auth.mfa.challengeAndVerify({ factorId, code });
  if (error) redirect("/verify?error=code");
  redirect("/queue");
}
