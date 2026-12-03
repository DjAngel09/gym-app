import type { Metadata } from "next";
import { AuthProvider } from "@/components/providers/auth-provider";
import { MuiProvider } from "@/components/providers/mui-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Forma — Entrenamiento personal",
  description:
    "Crea tus rutinas, registra tus sesiones y sigue tu progreso con tu cuenta de Forma.",
  applicationName: "Forma",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Forma",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111715",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>
        <MuiProvider>
          <AuthProvider>{children}</AuthProvider>
        </MuiProvider>
      </body>
    </html>
  );
}
