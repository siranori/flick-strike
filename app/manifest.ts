import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FLICK/STRIKE — 8방향 리듬게임",
    short_name: "FLICK/STRIKE",
    description: "네온 볼로 8방향 큐브, 링, 벽을 돌파하는 음악 연동 3D 리듬 액션",
    id: "/",
    start_url: "/",
    scope: "/",
    lang: "ko",
    categories: ["games", "music"],
    display: "standalone",
    background_color: "#08090d",
    theme_color: "#08090d",
    orientation: "portrait-primary",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    ],
  };
}
