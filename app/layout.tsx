import AccountProvider from "@/components/account-provider";
import type { Metadata } from "next";
import "./globals.css";
import Sidebar, { SidebarToggle } from "@/components/sidebar";
import ThemeProvider from "@/components/theme-provider";
import DeletionProvider from "@/components/deletion-provider";
import ErrorBoundary from "@/components/error-boundary";

export const metadata: Metadata = {
  title: "CharacterChat Dev",
  description: "自定义角色对话应用",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="h-dvh overflow-hidden antialiased">
        <AccountProvider><ThemeProvider>
          <ErrorBoundary>
            <DeletionProvider>
            <div className="flex h-screen">
              <Sidebar />
              <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
                <SidebarToggle />
                {children}
              </main>
            </div>
            </DeletionProvider>
          </ErrorBoundary>
        </ThemeProvider></AccountProvider>
      </body>
    </html>
  );
}
