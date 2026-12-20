"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CalendarDays, Eye, EyeOff } from "lucide-react";
import type { Bootstrap } from "@/lib/booking-types";
import { BusinessBrand, useBusinessTitle } from "./BusinessBrand";
import "./admin-access.css";

export type AccessState = "signin" | "forbidden" | "setup" | "locked";

export const adminAccessLost = "forma-admin-access-lost";
export const adminConnectionLost = "forma-admin-connection-lost";

export async function adminFetch(input: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("X-Forma-Admin", "1");
  try {
    const response = await fetch(input, { ...init, headers, credentials: "same-origin", cache: "no-store" });
    if (response.status === 401 || response.status === 403) window.dispatchEvent(new Event(adminAccessLost));
    else if (response.status >= 500) window.dispatchEvent(new Event(adminConnectionLost));
    return response;
  } catch (error) {
    if (!init?.signal?.aborted) window.dispatchEvent(new Event(adminConnectionLost));
    throw error;
  }
}

const copy = {
  signin: { title: "Administrator sign-in", text: "Sign in with your authorized ChatGPT account to continue to the booking workspace." },
  forbidden: { title: "Administrator access required", text: "This account doesn’t have access to the workspace. Switch to the account your business uses to manage bookings." },
  setup: { title: "Set your admin password", text: "Create a password for this workspace. You’ll use it alongside your authorized account to manage bookings." },
  locked: { title: "Unlock your workspace", text: "Enter your admin password to open the calendar and manage bookings." },
};

function PasswordField({ label, name, setup, show, hintId }: { label: string; name: string; setup: boolean; show: boolean; hintId?: string }) {
  return <label className="aa-field">
    <span>{label}</span>
    <input type={show ? "text" : "password"} name={name} required minLength={setup ? 15 : 1} maxLength={128}
      autoComplete={setup ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false} aria-describedby={hintId} />
  </label>;
}

export default function AdminAccess({ state, username }: { state: AccessState; username?: string }) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const hintId = useId();
  const setup = state === "setup";
  const passwordRequired = setup || state === "locked";
  const [brand, setBrand] = useState<{ name: string; logoUrl?: string }>();
  useBusinessTitle("Admin workspace", brand?.name);
  useEffect(() => {
    const controller = new AbortController();
    async function loadBrand() {
      try {
        const response = await fetch("/api/bootstrap?public=1", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const { settings } = await response.json<Bootstrap>();
        if (!controller.signal.aborted) setBrand({ name: settings.name, logoUrl: settings.logoUrl });
      } catch { /* The sign-in form remains usable when branding is unavailable. */ }
    }
    void loadBrand();
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError("");
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = fields.get("password");
    if (typeof password !== "string" || !password) return;
    if (setup && (password.length < 15 || password.length > 128)) {
      setError("Choose a password between 15 and 128 characters.");
      return;
    }
    if (setup && password !== fields.get("confirmation")) {
      setError("The passwords don’t match. Enter your password again.");
      const confirmation = form.elements.namedItem("confirmation");
      if (confirmation instanceof HTMLInputElement) confirmation.focus();
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const response = await fetch(setup ? "/api/admin/setup" : "/api/admin/login", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
      });
      if (response.ok || (setup && response.status === 409)) {
        form.reset();
        window.location.replace("/admin");
        return;
      }
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (response.status === 403) {
        form.reset();
        window.location.replace("/admin");
        return;
      }
      setError(body.error || (response.status === 429 ? "Too many attempts. Try again later." : "Could not unlock the workspace. Try again."));
      if (response.status === 401 && !setup) {
        const input = form.elements.namedItem("password");
        if (input instanceof HTMLInputElement) { input.value = ""; input.focus(); }
      }
    } catch {
      setError("Could not connect to the workspace. Check your connection and try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <main className="aa-page">
    <section className="aa-card" aria-labelledby="aa-title">
      <BusinessBrand name={brand?.name} logoUrl={brand?.logoUrl} fallback="Booking workspace" className="aa-brand" />
      <h1 id="aa-title">{copy[state].title}</h1>
      <p className="aa-lede">{copy[state].text}</p>
      {passwordRequired ? <form className="aa-form" method="post" action={setup ? "/api/admin/setup" : "/api/admin/login"} onSubmit={submit} autoComplete="on">
        {username && <input type="text" className="aa-account" name="username" autoComplete="username" readOnly tabIndex={-1} aria-label="Account email" value={username} />}
        <PasswordField label={setup ? "New admin password" : "Admin password"} name="password" setup={setup} show={show} hintId={setup ? hintId : undefined} />
        {setup && <><p className="aa-hint" id={hintId}>Use 15–128 characters. A long passphrase works well.</p>
          <PasswordField label="Confirm admin password" name="confirmation" setup show={show}/></>}
        <button className="aa-eye" type="button" aria-pressed={show} onClick={() => setShow(prev => !prev)}>
          {show ? <EyeOff size={16}/> : <Eye size={16}/>} {show ? "Hide" : "Show"} password{setup ? "s" : ""}
        </button>
        {error && <p className="aa-error" role="alert">{error}</p>}
        <button className="aa-action" type="submit" disabled={busy}>{busy ? (setup ? "Saving password…" : "Unlocking…") : setup ? "Set password and continue" : "Unlock workspace"}</button>
      </form> : state === "signin" ? <a className="aa-action" href="/signin-with-chatgpt?return_to=%2Fadmin" target="_top">Sign in with ChatGPT</a>
        : <a className="aa-action" href="/signout-with-chatgpt?return_to=%2Fadmin" target="_top">Switch account</a>}
      <div className="aa-foot"><a href="/book"><CalendarDays size={16}/> Customer booking page</a></div>
    </section>
  </main>;
}
