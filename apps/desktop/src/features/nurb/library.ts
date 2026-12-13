import { nurbItems as buildItems, type NurbItem as SharedItem } from "@volum/shared/nurb";
import type { NurbFolder, NurbProject } from "../../types";

export { libraryItems, NURB_TAG } from "@volum/shared/nurb";
export type NurbItem = SharedItem<NurbFolder>;

export function nurbItems(projects: NurbProject[], folders: NurbFolder[]) {
  return buildItems(projects, folders, folder => folder.path);
}
