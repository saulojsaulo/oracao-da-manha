import type { Metadata, Viewport } from "next";
import AuthProvider from "@/components/AuthProvider";
import Shell from "@/components/Shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Oração da Manhã · Roteiros",
  description: "Roteiros diários e teleprompter da Oração da Manhã.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f3f6fa" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body>
        <AuthProvider>
          <Shell>{children}</Shell>
        </AuthProvider>
      </body>
    </html>
  );
}
