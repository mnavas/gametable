import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { LanguageGate } from "../components/Language";
import { UIProvider } from "../components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "GameTable",
  description: "Self-hosted virtual tabletop for D&D and any tabletop RPG",
};

export const viewport: Viewport = { themeColor: "#121218", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <LanguageGate>
          <UIProvider>{children}</UIProvider>
        </LanguageGate>
      </body>
    </html>
  );
}
