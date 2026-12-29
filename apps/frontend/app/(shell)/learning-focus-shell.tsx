"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SidebarInset, useSidebar } from "@dse-pms/ui";
import { isLearningFocusRoute } from "@/lib/learning-hub-pilot";
import { AppSidebar } from "./sidebar";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { MOBILE_APP_SHELL_LAYOUT } from "./mobile-app-navigation";
import { RoleAccessGuard } from "./role-access-guard";

const FocusContext = createContext({ available: false, active: false, toggle: () => {} });
export function useLearningFocus() { return useContext(FocusContext); }

/** Only the presentation changes: the same guarded page subtree remains mounted. */
export function LearningFocusShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const available = isLearningFocusRoute(pathname, process.env.NEXT_PUBLIC_LEARNING_HUB_PILOT_OFFERING_ID);
  const [view, setView] = useState({ pathname, normal: false });
  // Reset the layout preference on navigation, not when a student toggles the shell.
  if (view.pathname !== pathname) setView({ pathname, normal: false });
  const active = available && (view.pathname !== pathname || !view.normal);
  const { setOpenMobile } = useSidebar();
  useEffect(() => { if (active) setOpenMobile(false); }, [active, setOpenMobile]);

  return (
    <FocusContext.Provider value={{ available, active, toggle: () => setView({ pathname, normal: active }) }}>
      {!active && <AppSidebar />}
      <SidebarInset data-learning-focus={active ? "true" : "false"} className={active
        ? "h-dvh min-w-0 overflow-hidden pb-[env(safe-area-inset-bottom)]"
        : MOBILE_APP_SHELL_LAYOUT.inset}>
        <RoleAccessGuard>{children}</RoleAccessGuard>
        {!active && <MobileBottomNav />}
      </SidebarInset>
    </FocusContext.Provider>
  );
}
