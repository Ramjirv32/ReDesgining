import type { Metadata } from "next";
import { Anek_Tamil } from "next/font/google";
import "./globals.css";

const anekTamil = Anek_Tamil({
  variable: "--font-anek-tamil",
  subsets: ["tamil", "latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Ticpin Admin Dashboard",
  description: "Administrative console for managing Ticpin platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${anekTamil.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-sans bg-zinc-50 text-zinc-950">
        {children}
      </body>
    </html>
  );
}
