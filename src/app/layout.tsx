import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Financeiro", template: "%s · Financeiro" },
  description: "Sistema financeiro do escritório",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#610635" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
