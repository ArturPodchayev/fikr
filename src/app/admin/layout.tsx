import type { ReactNode } from "react";
import localFont from "next/font/local";
import "../globals.css";

const onest = localFont({ variable: "--font-onest", src: "../../fonts/onest-var.ttf", weight: "400 800" });

/**
 * Служебный раздел: живёт вне [locale], язык один — русский (команда и пилоты
 * работают на нём). Из индекса закрыт.
 */
export const metadata = { title: "admin — fikrhaq", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={`${onest.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
