import type { Metadata } from "next";
import { Anek_Latin } from "next/font/google";
import "./globals.css";

const anekLatin = Anek_Latin({
  subsets: ["latin"],
  variable: "--font-anek-latin",
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Ticpin Links | Event Short URLs",
  description: "Official Ticpin Event Short Link Management",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${anekLatin.variable} font-[family-name:var(--font-anek-latin)] h-full antialiased`}
    >
      <body className="min-h-full bg-white text-black flex flex-col font-[family-name:var(--font-anek-latin)]">
        {children}
      </body>
    </html>
  );
}
