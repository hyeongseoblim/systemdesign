import type { Metadata, Viewport } from "next";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./globals.css";
import { Suspense } from "react";
import Providers from "@/components/Providers";
import AppNavigation from "@/components/AppNavigation";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import SplashScreen from "@/components/SplashScreen";
import GlobalLoadingBar from "@/components/GlobalLoadingBar";

export const metadata: Metadata = {
  title: "STUDY WITH JOB — 커리어를 만드는 기술 학습",
  description: "매일 쌓이는 백엔드/시스템 디자인 학습 카드",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icon-192.png",
  },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "STUDY WITH JOB" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#111112" },
    { media: "(prefers-color-scheme: light)", color: "#f1f4f7" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="preload" as="image" href="/splash-mascot.webp?v=2" type="image/webp" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(sessionStorage.getItem("jobStudy::splashSeen")==="1"){document.documentElement.dataset.splash="skip";}}catch(e){}`,
          }}
        />
      </head>
      <body>
        <SplashScreen />
        <Suspense fallback={null}><GlobalLoadingBar /></Suspense>
        <Providers>
          <a className="skip-to-content" href="#main-content">본문으로 바로가기</a>
          <main id="main-content" className="app" tabIndex={-1}>{children}</main>
          <Suspense fallback={null}><AppNavigation /></Suspense>
          <ServiceWorkerRegister />
        </Providers>
      </body>
    </html>
  );
}
