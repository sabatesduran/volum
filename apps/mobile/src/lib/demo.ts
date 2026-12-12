import type { Credential, ServerStatus } from "../types";
import { filterLocalProjects } from "./localProjects";
import {
  sampleProjects,
  visualCollections,
  visualFolders,
  visualTags,
  visualJsonResponse,
  visualMediaEnvelope,
  visualStatus,
} from "../visualFixtures";

const DEMO_SERVER_ID = "volum-demo";

export const demoCredential: Credential = {
  serverId: DEMO_SERVER_ID,
  serverName: "Volum Demo",
  baseUrl: "demo://volum",
  deviceId: "demo-device",
  token: "demo-only",
};

const demoStatus: ServerStatus = {
  ...visualStatus,
  projectCount: sampleProjects.length,
  serverId: DEMO_SERVER_ID,
  name: demoCredential.serverName,
  capabilities: {
    ...visualStatus.capabilities,
    organizationWrites: false,
    photoUploads: false,
    fileUploads: false,
  },
};

export function isDemoCredential(credential: Credential) {
  return credential.serverId === DEMO_SERVER_ID;
}

export function demoJsonResponse(path: string) {
  const [route, query] = path.split("?");
  if (route === "/api/v1/status") return demoStatus;
  if (route === "/api/v1/projects") {
    const items = filterLocalProjects(sampleProjects, new URLSearchParams(query));
    return { items, total: items.length };
  }
  if (route === "/api/v1/collections") return visualCollections.map((collection) => ({
    ...collection, modelCount: sampleProjects.filter((project) => project.collectionIds.includes(collection.id)).length,
  }));
  if (route === "/api/v1/folders") return visualFolders.map((folder) => ({
    ...folder, modelCount: sampleProjects.filter((project) => project.folderId === folder.id).length,
  }));
  if (route === "/api/v1/tags") return visualTags.map((tag) => ({
    ...tag, modelCount: sampleProjects.filter((project) => project.tags.some((item) => item.id === tag.id)).length,
  }));
  return visualJsonResponse(path);
}

export const demoMediaEnvelope = visualMediaEnvelope;
