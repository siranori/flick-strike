import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "FLICK/STRIKE — 8방향 리듬게임";
const description = "휴대폰 기울기 또는 마우스로 네온 볼을 조작해 8방향 큐브를 타격하고, 움직이는 링과 벽을 돌파하는 음악 연동 3D 리듬 액션 게임";

export const metadata: Metadata = {
  metadataBase: new URL("https://flick-slice-rhythm.every.chatgpt.site"),
  title,
  description,
  applicationName: "FLICK/STRIKE",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "FLICK/STRIKE", statusBarStyle: "black" },
  openGraph: { title, description, type: "website", siteName: "FLICK/STRIKE", locale: "ko_KR", url: "/", images: [{ url: "/og-strike.png", width: 1672, height: 941, alt: "FLICK/STRIKE 네온 8방향 리듬게임" }] },
  twitter: { card: "summary_large_image", title, description, images: [{ url: "/og-strike.png", alt: "FLICK/STRIKE 네온 8방향 리듬게임" }] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#08090d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        <link rel="preload" as="image" href="/song-cover-flick-strike.jpg?v=2" fetchPriority="high" />
      </head>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
