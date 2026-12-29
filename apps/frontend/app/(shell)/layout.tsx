import { SidebarProvider } from "@dse-pms/ui";
import { AuthGuard } from "./auth-guard";
import { LearningFocusShell } from "./learning-focus-shell";

/** The authenticated shell supports a distraction-free, pilot-only lesson layout. */
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <SidebarProvider>
        <LearningFocusShell>{children}</LearningFocusShell>
      </SidebarProvider>
    </AuthGuard>
  );
}
