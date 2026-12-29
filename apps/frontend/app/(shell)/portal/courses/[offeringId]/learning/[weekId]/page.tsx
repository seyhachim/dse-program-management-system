import { Topbar } from "../../../../../topbar";
import { PortalLearningHubWeek } from "../../portal-learning-hub-pilot";

export default async function PortalLearningWeekPage({
  params,
}: {
  params: Promise<{ offeringId: string; weekId: string }>;
}) {
  const { offeringId, weekId } = await params;
  return (
    <>
      <Topbar title="Weekly lesson" subtitle="Interactive Learning Hub" />
      <main className="flex-1 overflow-y-auto p-4 sm:p-5 md:p-7 lg:p-8">
        <PortalLearningHubWeek key={offeringId + ":" + weekId} offeringId={offeringId} weekId={weekId} />
      </main>
    </>
  );
}
