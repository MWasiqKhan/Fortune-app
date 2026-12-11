import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth";
import { getPlan } from "@/lib/config";
import { ToastProvider } from "@/components/ui/Toast";
import { Sidebar } from "@/components/shell/Sidebar";
import { MobileNav } from "@/components/shell/MobileNav";
import { TopBar } from "@/components/shell/TopBar";
import { PublicHeader } from "@/components/shell/PublicHeader";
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

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F7F3EC" };

function Footer() {
  return (
    <footer className="px-4 py-6 text-center text-[12px] text-text-muted md:px-10">
      © {new Date().getFullYear()} {APP_NAME} · {APP_TAGLINE}
      {paymentsMode() === "fake" && " · Testing version"}
    </footer>
  );
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  const plan = user ? getPlan(user.plan) : null;

  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable} h-full antialiased`}>
      <body className="min-h-full overflow-x-hidden">
        <ToastProvider>
          {user && plan ? (
            <div className="flex min-h-screen">
              <Sidebar
                user={{ name: user.name ?? "", email: user.email, isAdmin: user.role === "ADMIN", credits: user.credits, planName: plan.name, monthlyCredits: plan.monthlyCredits }}
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <MobileNav
                  user={{ name: user.name ?? "", email: user.email, isAdmin: user.role === "ADMIN", credits: user.credits, planName: plan.name, monthlyCredits: plan.monthlyCredits }}
                />
                <TopBar credits={user.credits} />
                <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 md:px-10 md:py-8">{children}</main>
                <div className="pb-16 md:pb-0">
                  <Footer />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-screen flex-col">
              <PublicHeader />
              <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 md:px-10 md:py-10">{children}</main>
              <Footer />
            </div>
          )}
        </ToastProvider>
      </body>
    </html>
  );
}
