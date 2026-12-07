import type { Metadata } from "next";
import { Suspense } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { ThemeProvider } from "next-themes";
import { ToastProvider } from "@/components/toaster";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { SavedProvider } from "@/components/saved-provider";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { FlashToast } from "@/components/flash-toast";
import { ProfileNudge } from "@/components/profile-nudge";

import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "DevGTM Jobs, by Reo.Dev",
  description: "GTM jobs at dev-tool and infra companies. Verified live, daily.",
  openGraph: { type: "website", siteName: "DevGTM Jobs", title: "DevGTM Jobs, by Reo.Dev", description: "GTM jobs at dev-tool and infra companies. Verified live, daily." },
  twitter: { card: "summary_large_image", title: "DevGTM Jobs, by Reo.Dev", description: "GTM jobs at dev-tool and infra companies. Verified live, daily." },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${GeistSans.variable} ${GeistMono.variable} font-sans antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ToastProvider>
            <SavedProvider>
              <SiteHeader />
              <ProfileNudge />
              <Suspense><FlashToast /></Suspense>
              {children}
              <SiteFooter />
            </SavedProvider>
          </ToastProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
