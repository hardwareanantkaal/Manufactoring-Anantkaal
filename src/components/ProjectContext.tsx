"use client";

import { createContext, useContext } from "react";
import type { Dashboard } from "@/db/schema";

export interface ProjectData {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  dashboard: Dashboard;
  createdAt: string;
}

export const ProjectCtx = createContext<{ project: ProjectData; reload: () => Promise<void> } | null>(null);

export function useProject() {
  const c = useContext(ProjectCtx);
  if (!c) throw new Error("useProject outside project layout");
  return c;
}
