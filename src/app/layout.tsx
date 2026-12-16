import type { Metadata, Viewport } from "next";
import { Chrome } from "../components/chrome";
import { pageViewer, viewerLabel } from "../lib/auth";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Trade Book", template: "%s · Trade Book" },
  description: "A personal small-cap momentum trade journal.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Trade Book", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#08090c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await pageViewer();
  return (
    <html lang="en">
      <body>
        {viewer ? (
          <Chrome name={viewerLabel(viewer)}>{children}</Chrome>
        ) : (
          <main className="main">
            <h1>Trade Book</h1>
            <p className="lede">Sign in with Cursor to open the journal.</p>
          </main>
        )}
      </body>
    </html>
  );
}
