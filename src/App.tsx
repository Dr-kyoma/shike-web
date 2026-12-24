import { lazy, Suspense } from "react";
import { SkeletonRows } from "@/components/common";
import { CourseDetailDrawer } from "@/components/detail/CourseDetailDrawer";
import { AppShell } from "@/components/layout";
import { UserManualDialog } from "@/components/manual";
import { SearchWorkspace } from "@/components/search/SearchWorkspace";
import { usePlannerStore } from "@/store/usePlannerStore";

const TimetableWorkspace = lazy(() =>
  import("@/components/timetable/TimetableWorkspace").then((m) => ({
    default: m.TimetableWorkspace,
  })),
);

const GraduationWorkspace = lazy(() =>
  import("@/components/graduation/GraduationWorkspace").then((m) => ({
    default: m.GraduationWorkspace,
  })),
);

const CompletedWorkspace = lazy(() =>
  import("@/components/completed/CompletedWorkspace").then((m) => ({
    default: m.CompletedWorkspace,
  })),
);

const DataManagementView = lazy(() =>
  import("@/components/data/DataManagementView").then((m) => ({
    default: m.DataManagementView,
  })),
);

export function App() {
  const workspace = usePlannerStore((s) => s.workspace);

  return (
    <AppShell
      overlays={
        <>
          <CourseDetailDrawer />
          <UserManualDialog />
        </>
      }
    >
      {workspace === "search" && <SearchWorkspace />}

      {workspace === "timetable" && (
        <Suspense fallback={<SkeletonRows count={8} />}>
          <TimetableWorkspace />
        </Suspense>
      )}

      {workspace === "graduation" && (
        <Suspense fallback={<SkeletonRows count={6} />}>
          <GraduationWorkspace />
        </Suspense>
      )}

      {workspace === "completed" && (
        <Suspense fallback={<SkeletonRows count={6} />}>
          <CompletedWorkspace />
        </Suspense>
      )}

      {workspace === "data" && (
        <Suspense fallback={<SkeletonRows count={6} />}>
          <DataManagementView />
        </Suspense>
      )}
    </AppShell>
  );
}

export default App;
