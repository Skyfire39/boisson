import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/AppShell";
import { SessionProvider } from "@/lib/session";
import { SCRIPT_THEME } from "@/lib/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Boissons & Emballages", template: "%s · Boissons" },
  description: "Gestion de vente de boissons en gros et d'emballages consignés",
  applicationName: "Boissons",
  appleWebApp: { capable: true, title: "Boissons", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_THEME }} />
      </head>
      <body className="min-h-full">
        <SessionProvider>
          <AppShell>{children}</AppShell>
        </SessionProvider>
      </body>
    </html>
  );
}
