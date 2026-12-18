import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  title: "fikr.uz — kompaniyalar muammoni hal qiladimi?",
  description:
    "O'zbekiston kompaniyalari haqida ochiq shikoyatlar va reyting: kim tez javob beradi va muammoni hal qiladi.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uz" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
