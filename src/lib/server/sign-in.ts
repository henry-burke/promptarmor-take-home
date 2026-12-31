import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { allowed } from "./limits";
import { db } from "./access";

export async function throttleLogin() {
  const h = await headers();
  const key = process.env.VERCEL
    ? (h.get("x-vercel-forwarded-for") ?? "unknown")
    : "local";
  if (!(await allowed(db(), "sign-in", key, 30)))
    redirect("/login?error=limit");
}
