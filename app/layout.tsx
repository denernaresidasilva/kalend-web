import { headers } from "next/headers";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./styles/kalend-tokens.css";
import "./styles/kalend-components.css";
import "./styles/super-admin-shell.css";
import "./styles/kalend-plans.css";
import "./styles/landing.css";
import "./styles/onboarding.css";
import "./styles/landing-controls.css";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { paletteScript } from "@/lib/palette";
import "./styles/kalend-palettes.css";
import { themeScript } from "@/lib/theme";
import { CommercialNotice } from "@/components/commercial-notice";
import { PwaProvider } from "@/components/pwa-provider";
import { CommercialEntry } from "@/components/commercial-entry";
import { AuthProvider } from "@/components/auth-provider";
import { PushNotificationPrompt } from "@/components/push-notification-prompt";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kalend · Agenda e gestão",
  description: "Agendamentos e gestão para estabelecimentos e clientes",
  applicationName: "Kalend",
  appleWebApp: { capable: true, title: "Kalend", statusBarStyle: "default" },
  icons: { apple: "/icons/kalend-180.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#090a0c" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript + ";" + paletteScript }} /></head>
      <body className="min-h-full flex flex-col"><ThemeProvider><AuthProvider><PwaProvider /><PushNotificationPrompt /><CommercialNotice /><CommercialEntry>{children}</CommercialEntry></AuthProvider></ThemeProvider></body>
    </html>
  );
}
