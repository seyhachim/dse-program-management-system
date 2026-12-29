import { Topbar } from "../../../topbar";
import { PortalCourse } from "./portal-course";

export default async function PortalCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ offeringId: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { offeringId } = await params;
  const { tab } = await searchParams;
  const initialTab = tab === "learning" ? "learning" : "overview";
  return (
    <>
      <Topbar
        title="Course"
        subtitle="Approved learning information for your class"
      />
      <main className="flex-1 overflow-y-auto p-4 sm:p-5 md:p-7 lg:p-8">
        <PortalCourse key={`${offeringId}:${initialTab}`} offeringId={offeringId} initialTab={initialTab} />
      </main>
    </>
  );
}
