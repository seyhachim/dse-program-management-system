import type { QueryClient } from "@tanstack/react-query";
import type { OfferingView } from "@dse-pms/shared-types";
import { protectedQueryKey } from "./query-client";

export type OfferingSaveKind = "bound" | "created" | "updated" | "activated";

export interface OfferingSaveFeedback {
  message: string;
}

export function offeringSaveFeedbackKey(userId: string) {
  return protectedQueryKey({ userId }, "offering-save-feedback");
}

/**
 * Only call after the server has confirmed a mutation. Keep feedback and
 * immediate list reconciliation in the same authenticated, memory-only cache.
 * Do not fabricate a list when it has not been loaded.
 */
export async function recordConfirmedOfferingSave(
  queryClient: QueryClient,
  userId: string,
  offering: OfferingView,
  kind: OfferingSaveKind,
): Promise<void> {
  const key = protectedQueryKey({ userId }, "offerings", "list");
  const label = [offering.course?.code, offering.sectionCode].filter(Boolean).join(" · ");
  const action = kind === "bound"
    ? "binding saved successfully. The offering remains Planned."
    : kind === "activated"
      ? "activated successfully."
      : kind === "created"
        ? "created successfully."
        : "changes saved successfully.";
  queryClient.setQueryData<OfferingSaveFeedback>(offeringSaveFeedbackKey(userId), () => ({
    message: `${label}: ${action}`,
  }));

  // An older in-flight list read must not overwrite the confirmed response.
  // The mutation registry refreshes related resources; mark this exact list
  // stale again after reconciliation so it revalidates on navigation.
  try {
    await queryClient.cancelQueries({ queryKey: key, exact: true });
    queryClient.setQueryData<OfferingView[]>(key, (current) =>
      current?.map((row) => row.id === offering.id ? offering : row),
    );
    await queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: "none" });
  } catch (error) {
    // A cache refresh failure cannot undo a successful server write.
    console.error("Could not reconcile confirmed Offering save", error);
  }
}
