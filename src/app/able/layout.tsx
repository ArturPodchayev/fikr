import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import "../globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "cyrillic"] });

/**
 * Статические страницы результата Able ID живут вне [locale]: их URL прописывает
 * поддержка Able ID и он один на все языки. Тексты выбирают язык из cookie внутри
 * Suspense (result.tsx); атрибут lang оставляем базовым uz.
 */
export default function AbleLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="uz" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
