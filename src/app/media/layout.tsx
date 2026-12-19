import type { ReactNode } from "react";
import localFont from "next/font/local";
import "../globals.css";

const onest = localFont({ variable: "--font-onest", src: "../../fonts/onest-var.ttf", weight: "400 800" });

/**
 * Медиа-срез рынка: живёт вне [locale], язык один — русский (редакции
 * работают на нём). Из индекса закрыт: страница не для читателей сайта.
 */
export const metadata = { title: "Рынок — fikrhaq", robots: { index: false, follow: false } };

export default function MediaLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={`${onest.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
