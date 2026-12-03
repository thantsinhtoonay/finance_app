import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { MotionConfig } from "framer-motion";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { ThemeInit } from "@/components/budget/theme-init";
import { I18nInit } from "@/components/budget/i18n-init";
import { useSettingsStore } from "@/lib/settings/store";
import appCss from "../styles.css?url";

import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/padauk/400.css";
import "@fontsource/padauk/700.css";

const APP_NAME = "Shal Su";

function RootShell() {
  // Re-render the whole tree when the display currency changes so every
  // formatMoney() call on mounted pages picks up the new symbol. The actual
  // sync from persisted settings happens inside the index route's
  // useLayoutEffect (see routes/index.tsx) so hydration still matches SSR.
  useSettingsStore((s) => s.currency);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        <ThemeInit />
        <I18nInit />
        <PreviewHostBridge />
        <AuthProvider>
          {/* reducedMotion="user": framer-motion springs/layout animations
              ignore the OS "reduce motion" setting by default; this makes
              every motion.* component in the app honor it (CSS animations
              are already covered by the prefers-reduced-motion block in
              styles.css). */}
          <MotionConfig reducedMotion="user">
            <Outlet />
          </MotionConfig>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      // viewport-fit=cover: lets env(safe-area-inset-*) report real values on
      // notched iPhones, otherwise the bottom nav / sheet padding is 0.
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: APP_NAME },
      {
        name: "description",
        content: "A personal finance tracker — income, expenses, budgets, and savings goals.",
      },
      { name: "theme-color", content: "#b8860b" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
    ],
  }),
  component: RootShell,
});
