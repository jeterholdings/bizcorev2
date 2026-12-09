import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "BizCore — Business, connected.",
  description:
    "Your team, work, and business operations in one connected workspace.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
