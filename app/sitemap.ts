import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{
    url: "https://flick-slice-rhythm.every.chatgpt.site/",
    changeFrequency: "weekly",
    priority: 1,
  }];
}
