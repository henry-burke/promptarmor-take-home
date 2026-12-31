"use client";
import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { verify } from "../account";
export function Enroll() {
  const [setup, setSetup] = useState<{ id: string; secret: string }>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  async function start() {
    setBusy(true);
    setError(false);
    try {
      const { data, error } = await createClient().auth.mfa.enroll({
        factorType: "totp",
        issuer: "ClearPath",
      });
      if (error) throw error;
      setSetup({ id: data.id, secret: data.totp.secret });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return setup ? (
    <form action={verify} className="space-y-4">
      <p>
        In your authenticator, add a time-based account using this private setup
        key. Keep it secret.
      </p>
      <code className="block break-all">{setup.secret}</code>
      <input type="hidden" name="factorId" value={setup.id} />
      <label>
        Authenticator code
        <input
          required
          name="code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          autoComplete="one-time-code"
        />
      </label>
      <button className="primary">Finish setup</button>
    </form>
  ) : (
    <>
      <p>Add a second factor before opening your workspace.</p>
      <button className="primary" disabled={busy} onClick={start}>
        Set up authenticator
      </button>
      {error && (
        <p role="alert">
          Setup unavailable. Retry or contact your administrator.
        </p>
      )}
    </>
  );
}
