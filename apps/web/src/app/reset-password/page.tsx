"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { error } = await createSupabaseBrowserClient().auth.updateUser({
      password,
    });
    setMessage(
      error
        ? error.message
        : "Password updated. You can return to your dashboard.",
    );
  }
  return (
    <main className="site-shell">
      <section className="page-content auth-page">
        <h1>Set a new password</h1>
        <form className="device-form" onSubmit={submit}>
          <label>
            New password
            <input
              required
              minLength={8}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button className="gold-button large" type="submit">
            Update password
          </button>
          {message && <p className="form-success">{message}</p>}
        </form>
        <Link className="text-link" href="/profile">
          Return to profile
        </Link>
      </section>
    </main>
  );
}
