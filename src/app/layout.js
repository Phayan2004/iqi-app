import { Kanit, Oswald } from "next/font/google";
import "./globals.css";

const kanit = Kanit({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-kanit",
  display: "swap",
});

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-oswald",
  display: "swap",
});

export const metadata = {
  title: "IQI Thailand — Real Estate AI Hub",
  description: "ระบบจัดการและแจ้งเตือนทรัพย์อสังหาฯ อัตโนมัติ IQI Thailand",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "IQI Thailand",
  },
};

export const viewport = {
  themeColor: "#4E8C49",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="th" className={`${kanit.variable} ${oswald.variable}`}>
      <head>
        <link rel="apple-touch-icon" href="/icon-192.png" />
        <link rel="icon" href="/iqi-logo.svg" type="image/svg+xml" />
      </head>
      <body className="min-h-screen bg-[#F2F9F1] text-[#1B3A19] font-sans antialiased selection:bg-[#73E66B]/40 selection:text-[#1B3A19]">
        {children}
      </body>
    </html>
  );
}
