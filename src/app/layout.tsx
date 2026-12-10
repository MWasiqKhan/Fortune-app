import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, APP_TITLE } from "@/lib/brand";
import { paymentsMode } from "@/lib/fake-payments";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: APP_TITLE, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  openGraph: { title: APP_TITLE, description: APP_DESCRIPTION, siteName: APP_NAME, type: "website" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Navbar user={user} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">{children}</main>
        <footer className="border-t border-line py-6 text-center text-xs text-ink-soft">
          © {new Date().getFullYear()} {APP_NAME} · {APP_TAGLINE}
          {paymentsMode() === "fake" && " · Testing version"}
        </footer>
      </body>
    </html>
  );
}
