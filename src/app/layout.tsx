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
    <html lang="en" className="dark">
      <body className="font-sans antialiased bg-[#060913] text-slate-100 selection:bg-sky-500/30 selection:text-sky-100">
        {children}
      </body>
    </html>
  );
}
