import type { MetadataRoute } from "next";

const SITE_URL = "https://gdarena-4h9r.onrender.com";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/create", "/join"],
        disallow: ["/room/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

