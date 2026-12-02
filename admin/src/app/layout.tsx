import type { Metadata } from "next";
import { Golos_Text } from "next/font/google";
import "./globals.css";

const golos = Golos_Text({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-golos",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AERA Admin — Аналитика и продажи",
  description: "Приватная аналитическая панель управления AERA Bishkek",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
  icons: {
    icon: "/avatar-mark.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={golos.variable}>
      <body className="min-h-screen bg-white text-[#111312]">{children}</body>
    </html>
  );
}
