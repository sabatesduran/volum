import { createContext, useContext, useMemo, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../../lib/tauri/api";
import type { LibraryRoot, NurbFolder, NurbSources } from "../../types";
import { nurbItems, type NurbItem } from "./library";

interface Discovery {
  sources?: NurbSources;
  byModel: Map<string, NurbFolder>;
  items: NurbItem[];
  failed: boolean;
  loading: boolean;
}

const NurbContext = createContext<Discovery>({
  byModel: new Map(), items: [], failed: false, loading: false
});

export function NurbProvider({ roots, children }: { roots: LibraryRoot[]; children: ReactNode }) {
  const { data: sources, isError, isLoading } = useQuery({
    queryKey: ["nurb-sources", roots.map(root => [root.id, root.path, root.status, root.lastScanAt])],
    queryFn: api.nurbSources,
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnWindowFocus: true,
    gcTime: 0
  });
  const library = useQuery({
    queryKey: ["nurb-projects", sources?.databasePath],
    queryFn: api.nurbProjects,
    enabled: Boolean(sources?.databasePath),
    refetchOnWindowFocus: true,
    staleTime: 0,
    gcTime: 0,
    retry: false
  });
  const value = useMemo(() => {
    const byModel = new Map<string, NurbFolder>();
    const folders = sources?.folders ?? [];
    for (const folder of folders) {
      for (const model of folder.models) byModel.set(model.id, folder);
    }
    return {
      sources, byModel, items: nurbItems(library.data ?? [], folders),
      failed: isError || library.isError, loading: isLoading || library.isLoading
    };
  }, [sources, isError, isLoading, library.data, library.isError, library.isLoading]);
  return <NurbContext.Provider value={value}>{children}</NurbContext.Provider>;
}

export function useNurb() {
  return useContext(NurbContext);
}
