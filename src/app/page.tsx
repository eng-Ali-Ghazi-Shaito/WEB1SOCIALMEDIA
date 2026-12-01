import type { Metadata } from "next";
import Link from "next/link";
import { BrandWordmark } from "@/components/brand-logo";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
  openGraph: {
    url: "/",
  },
};

export default function Home() {
  return (
    <main className="auth-page">
      <div className="auth-column">
        <section className="auth-box">
          <h1 className="auth-logo">
            <BrandWordmark />
          </h1>
          <h2 className="auth-title">Share photos and stay close to your people.</h2>
          <p className="auth-description">
            Macgram is a place to share moments, discover people, and keep up with
            the friends you follow.
          </p>
          <div className="auth-form">
            <Link className="btn btn-primary btn-block auth-submit" href="/signup">
              Sign up
            </Link>
            <Link className="auth-help" href="/login">
              Log in
            </Link>
          </div>
        </section>
        <section className="auth-box auth-switch">
          Already have an account? <Link href="/login">Log in</Link>
        </section>
      </div>
      <footer className="auth-footer">© 2026 MACGRAM</footer>
    </main>
  );
}
