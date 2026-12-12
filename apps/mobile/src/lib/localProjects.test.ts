import { describe, expect, it } from "vitest";
import { demoJsonResponse } from "./demo";
import { filterLocalProjects } from "./localProjects";
import { sampleProjects } from "../visualFixtures";
import type { Collection, CompanionPage, ProjectSummary } from "../types";

function demoList(query = "") {
  return demoJsonResponse(`/api/v1/projects?${query}`) as CompanionPage<ProjectSummary>;
}

describe("local libraries", () => {
  it("can open every listed sample, including its documentation and related list", () => {
    const { items, total } = demoList();
    expect(items).toHaveLength(4);
    expect(total).toBe(items.length);
    expect(demoJsonResponse("/api/v1/status")).toMatchObject({ projectCount: total });
    for (const item of items) {
      const path = `/api/v1/projects/${item.id}`;
      expect(demoJsonResponse(path)).toMatchObject({
        id: item.id, assets: expect.arrayContaining([expect.objectContaining({ id: item.primaryAssetId })]),
      });
      expect(demoJsonResponse(path + "/documentation")).toHaveProperty("photos");
      expect(demoJsonResponse(path + "/related")).toBeInstanceOf(Array);
    }
  });

  it("keeps collection counts, searches, favorites and formats consistent", () => {
    for (const collection of demoJsonResponse("/api/v1/collections") as Collection[]) {
      expect(demoList(`collectionId=${collection.id}`).items).toHaveLength(collection.modelCount);
    }
    expect(demoList("favorite=true").items.map((item) => item.id)).toEqual(["project-benchy", "project-flexi-rex"]);
    expect(demoList("format=3mf&tagId=tag-calibrated").total).toBe(1);
    expect(demoList("search=nasa").items[0].id).toBe("project-nasa-wrench");
    expect(demoList("availability=offline").items).toHaveLength(0);
    expect(demoList("folderId=folder-workshop&sort=name").items.map((item) => item.id))
      .toEqual(["project-nasa-wrench", "project-stealthburner"]);
  });

  it("applies inclusive saved-search dates to the lightweight offline index", () => {
    const index = sampleProjects.map(({ assets, estimate, ...detail }) => detail);
    const params = new URLSearchParams("format=stl&dateField=added&dateFrom=2026-10-15&dateTo=2026-10-18&sort=added");
    expect(filterLocalProjects(index, params).map((item) => item.id)).toEqual(["project-flexi-rex", "project-nasa-wrench"]);
  });
});
