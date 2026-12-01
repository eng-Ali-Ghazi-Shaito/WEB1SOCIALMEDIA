import type { Metadata } from "next";
import Link from "next/link";
import { BrandWordmark } from "@/components/brand-logo";

export const metadata: Metadata = {
  title: {
    absolute: "Macgram — Share Photos and Connect with Friends",
  },
  description:
    "Macgram is a photo-sharing app to share everyday moments, find people to follow, and chat with friends.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Macgram",
    title: "Macgram — Share Photos and Connect with Friends",
    description:
      "Share everyday moments, follow people you know, and chat with friends on Macgram.",
  },
  twitter: {
    card: "summary",
    title: "Macgram — Share Photos and Connect with Friends",
    description:
      "Share everyday moments, follow people you know, and chat with friends on Macgram.",
  },
};

const websiteStructuredData = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Macgram",
  url: "https://macgram.xyz/",
};

export default function Home() {
  return (
    <main className="auth-page home-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(websiteStructuredData).replace(/</g, "\\u003c"),
        }}
      />
      <div className="auth-column">
        <section className="auth-box">
          <h1 className="auth-logo">
            <BrandWordmark />
          </h1>
          <h2 className="auth-title">Share photos and stay close to your friends.</h2>
          <p className="auth-description">
            Macgram is a photo-sharing app for sharing everyday moments, finding
            people to follow, and keeping up with the friends in your circle.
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

      <section className="home-seo-content" aria-labelledby="home-about-title">
        <h2 id="home-about-title">What is Macgram?</h2>
        <p>
          Macgram brings photo sharing and conversations together. Create a
          profile, follow people you know, share photos, and catch up through a
          personal feed and real-time one-to-one chat.
        </p>
        <div className="home-feature-grid">
          <article>
            <h3>Share everyday photos</h3>
            <p>Post the moments you want to share with the people who follow you.</p>
          </article>
          <article>
            <h3>Find your circle</h3>
            <p>Search for people by username and follow the accounts you care about.</p>
          </article>
          <article>
            <h3>Keep the conversation going</h3>
            <p>Like photos and chat directly with a friend in real time.</p>
          </article>
        </div>
        <p className="home-get-started">
          Ready to join Macgram? <Link href="/signup">Create your account</Link> or{" "}
          <Link href="/login">log in</Link>.
        </p>
      </section>
      <footer className="auth-footer">© 2026 MACGRAM</footer>
    </main>
  );
}
