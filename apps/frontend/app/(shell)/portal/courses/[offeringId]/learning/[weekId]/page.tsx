import { LearningWeekHeader } from "./learning-week-header";
import { PortalLearningHubWeek } from "../../portal-learning-hub-pilot";

export default async function PortalLearningWeekPage({
  params,
}: {
  params: Promise<{ offeringId: string; weekId: string }>;
}) {
  const { offeringId, weekId } = await params;
  return (
    <>
      <LearningWeekHeader />
      <main aria-label="Weekly lesson content" className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-3 sm:px-6 sm:py-5 lg:px-10">
        <PortalLearningHubWeek key={offeringId + ":" + weekId} offeringId={offeringId} weekId={weekId} />
      </main>
    </>
  );
}
