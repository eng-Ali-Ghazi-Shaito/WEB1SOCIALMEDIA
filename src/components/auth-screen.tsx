"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthField } from "@/components/auth-field";
import { BrandWordmark } from "@/components/brand-logo";
import { Icon } from "@/components/icon";
import { AUTH_SCREENS, type ScreenName } from "@/data/auth-screens";
import { isValidDemoUsername, isValidPasswordLength } from "@/lib/demo-validation";
import { apiRequest } from "@/lib/api-client";
import { useDemo } from "@/components/demo-provider";

export function AuthScreen({ screen }: { screen: ScreenName }) {
  const router = useRouter();
  const { refresh } = useDemo();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resetComplete, setResetComplete] = useState(false);
  const content = AUTH_SCREENS[screen];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "").toLowerCase();
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get(screen === "reset" ? "newPassword" : "password") ?? "");

    if (screen === "signup" && !isValidDemoUsername(username)) {
      setError("Use 1–30 lowercase letters, numbers, underscores or periods. A period can't start or end the username or repeat.");
      return;
    }
    if ((screen === "signup" || screen === "reset") && !isValidPasswordLength(password)) {
      setError("Your password must be between 8 and 128 characters.");
      return;
    }
    setBusy(true);
    try {
      if (screen === "login") {
        await apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: form.get("identifier"), password }) });
        await refresh();
        router.push("/feed");
      } else if (screen === "signup") {
        await apiRequest("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, fullName: form.get("fullName"), username, password }) });
        router.push("/verify-email");
      } else if (screen === "verify") {
        await apiRequest("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ email, code: form.get("code") }) });
        await refresh();
        router.push("/feed");
      } else if (screen === "forgot") {
        const result = await apiRequest<{ message: string }>("/api/auth/forgot-password", {
          method: "POST", body: JSON.stringify({ email }),
        });
        setNotice(result.message);
      } else if (screen === "reset") {
        const result = await apiRequest<{ message: string }>("/api/auth/reset-password", {
          method: "POST", body: JSON.stringify({ email, code: form.get("code"), newPassword: password }),
        });
        setResetComplete(true);
        setNotice(result.message);
        await refresh();
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Request failed. Please try again.");
    } finally { setBusy(false); }
  }

  return (
    <>
      <section className="auth-box">
        {content.icon ? (
          <span className="auth-icon">
            <Icon name={content.icon} size={48} />
          </span>
        ) : (
          <h1 className="auth-logo">
            <BrandWordmark />
          </h1>
        )}
        {content.title && <h1 className="auth-title">{content.title}</h1>}
        {content.description && <p className="auth-description">{content.description}</p>}
        {!resetComplete && <form
          className="auth-form"
          onSubmit={submit}
        >
          {content.fields.map((field) => (
            <AuthField field={field} key={field.name} />
          ))}
          <button className="btn btn-primary btn-block auth-submit" disabled={busy} type="submit">
            {busy ? "Please wait…" : content.button}
          </button>
          {(screen === "verify" || screen === "reset") && (
            <button
              className="text-link"
              disabled={busy}
              onClick={async (event) => {
                const form = event.currentTarget.form;
                const email = String(new FormData(form ?? undefined).get("email") ?? "").trim().toLowerCase();
                setError("");
                setNotice("");
                setBusy(true);
                try {
                  const endpoint = screen === "reset" ? "/api/auth/forgot-password" : "/api/auth/resend-code";
                  const result = await apiRequest<{ message: string }>(endpoint, { method: "POST", body: JSON.stringify({ email }) });
                  setNotice(result.message);
                } catch (requestError) {
                  setError(requestError instanceof Error ? requestError.message : "Could not resend the code.");
                } finally { setBusy(false); }
              }}
              type="button"
            >
              Resend code
            </button>
          )}
        </form>}
        {error && <p className="form-message form-error" role="alert">{error}</p>}
        {notice && <p className="form-message form-success" role="status">{notice}</p>}
        {screen === "forgot" && notice && <Link className="btn btn-primary btn-block" href="/reset-password">Enter reset code</Link>}
        {resetComplete && <Link className="btn btn-primary btn-block" href="/login">Log in with your new password</Link>}
        {screen === "login" && <Link className="auth-help" href="/verify-email">Verify your email</Link>}
        {content.helpLink && (
          <Link className="auth-help" href={content.helpLink.href}>
            {content.helpLink.text}
          </Link>
        )}
      </section>
      <section className="auth-box auth-switch">
        {content.switchPrompt} <Link href={content.switchLink.href}>{content.switchLink.text}</Link>
      </section>
    </>
  );
}
