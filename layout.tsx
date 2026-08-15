import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Super Easy | Capricornio Coffees",
  description: "Checklists de embarque, do patio ao PDF final.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/app-icon.png", apple: "/app-icon.png" },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Super Easy" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><head><meta name="theme-color" content="#981f3a" /><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" /></head><body>{children}</body></html>;
}
