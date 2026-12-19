import type { ReactNode } from "react";
import localFont from "next/font/local";
import "../globals.css";

const onest = localFont({ variable: "--font-onest", src: "../../fonts/onest-var.ttf", weight: "400 800" });

/**
 * Статические страницы результата Able ID живут вне [locale]: их URL прописывает
 * поддержка Able ID и он один на все языки. Тексты выбирают язык из cookie внутри
 * Suspense (result.tsx); атрибут lang оставляем базовым uz.
 */
export default function AbleLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="uz" className={`${onest.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
