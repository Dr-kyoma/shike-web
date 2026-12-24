import { create } from "zustand";
import { createAcademicSlice } from "./slices/academicSlice";
import { createPlanSlice } from "./slices/planSlice";
import { createServerSlice } from "./slices/serverSlice";
import { createUiSlice } from "./slices/uiSlice";
import type { PlannerState } from "./types";

export type { PlannerState } from "./types";

export const usePlannerStore = create<PlannerState>()((...args) => ({
  ...createPlanSlice(...args),
  ...createUiSlice(...args),
  ...createServerSlice(...args),
  ...createAcademicSlice(...args),
}));
