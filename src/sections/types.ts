import type { ReactNode } from "react";

/** Shared presentation controls; persistence and overlay state stay in App. */
export interface SectionEditingProps {
  samples: boolean;
  editButton: (section: string) => ReactNode;
  number?: string;
}
