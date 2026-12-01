import type { Metadata, Viewport } from "next";
import { Grand_Hotel } from "next/font/google";
import { ThemeSync } from "@/components/theme-sync";
import { DEFAULT_THEME, THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const brandFont = Grand_Hotel({
  variable: "--font-brand",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://macgram.xyz"),
  title: {
    default: "Macgram — Share Photos and Connect with Friends",
    template: "%s | Macgram",
  },
  description:
    "Macgram is a social photo-sharing app to share moments, discover people, and stay close to the friends you follow.",
  openGraph: {
    type: "website",
    siteName: "Macgram",
    title: "Macgram | Share photos and stay connected",
    description:
      "Share moments, discover people, and stay close to the friends you follow on Macgram.",
  },
  twitter: {
    card: "summary",
    title: "Macgram | Share photos and stay connected",
    description:
      "Share moments, discover people, and stay close to the friends you follow on Macgram.",
  },
};

// viewportFit "cover" is what makes env(safe-area-inset-*) return real values on
// iPhones; without it the tab bar sits under the home indicator.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline script may change data-theme before React hydrates.
    <html lang="en" className={brandFont.variable} data-theme={DEFAULT_THEME} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeSync />
        <div className="app-root">{children}</div>
      </body>
    </html>
  );
}
