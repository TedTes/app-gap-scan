import "./globals.css";
import Shell from "@/components/Shell.tsx";

export const metadata = { title: "Starwedge", description: "Find App Store niches where many users are unhappy right now, and what would win them over." };
export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body data-tab="discover"><Shell>{children}</Shell></body>
    </html>
  );
}
