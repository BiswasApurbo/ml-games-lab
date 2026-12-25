import type { Metadata, Viewport } from "next";
import { Martian_Mono, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const body = Schibsted_Grotesk({ variable: "--font-body", subsets: ["latin"] });
const code = Martian_Mono({ variable: "--font-code", subsets: ["latin"] });

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? (host ? `https://${host}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "ML Games Lab", template: "%s | ML Games Lab" },
  description:
    "Three browser games where the machine learning is real: evolve neural networks, fool a digit classifier, and train a Q-learning agent.",
  openGraph: { type: "website", siteName: "ML Games Lab" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0e1116" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${code.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
