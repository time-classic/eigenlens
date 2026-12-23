import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EigenLens — Interactive Linear Algebra & AI Geometric Lab",
  description:
    "See linear transformations, eigenvectors, determinants, and 3-step SVD come alive at 60fps — powered by a deterministic math engine and DeepSeek AI geometric tutoring.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased bg-[#f4f6fb] text-slate-900 dark:bg-black dark:text-slate-100 selection:bg-sky-500/20 selection:text-sky-900 dark:selection:bg-[#58c4dd]/30 dark:selection:text-white">
        {children}
      </body>
    </html>
  );
}
