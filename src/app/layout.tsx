import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { ToastProvider } from "@/components/ui/Toast";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, APP_TITLE } from "@/lib/brand";
import { paymentsMode } from "@/lib/fake-payments";

// "Ink & Paper": Fraunces for headings and reading text (optical sizes), Inter for everything else
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["opsz"], display: "swap" });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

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
    <html lang="en" className={`${fraunces.variable} ${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <ToastProvider>
        <Navbar user={user} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">{children}</main>
        </ToastProvider>
        <footer className="border-t border-line py-6 text-center text-xs text-ink-soft">
          © {new Date().getFullYear()} {APP_NAME} · {APP_TAGLINE}
          {paymentsMode() === "fake" && " · Testing version"}
        </footer>
      </body>
    </html>
  );
}
