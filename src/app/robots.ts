import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/feed",
        "/search",
        "/notifications",
        "/conversations",
        "/posts/new",
      ],
    },
    sitemap: "https://macgram.xyz/sitemap.xml",
  };
}
