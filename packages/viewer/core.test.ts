import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { normalizeObject, parseViewerMesh, viewerObjectBounds, visibleObjectSphere } from "./core";

// Each object is a single triangle. Only the red channel varies.
function coloredObjects(reds: number[]) {
  const count = reds.length;
  const header = 40 + count * 32;
  const buffer = new ArrayBuffer(header + count * (36 + 20));
  new Uint8Array(buffer).set(new TextEncoder().encode("VLM5"));
  new Uint32Array(buffer, 4, 2).set([count * 3, count * 3]);
  new Float32Array(buffer, 12, 6).set([0, 0, 0, count, 1, 0]);
  new Uint32Array(buffer, 36, 1)[0] = count;
  const positions = new Float32Array(buffer, header, count * 9);
  const indices = new Uint32Array(buffer, header + count * 36, count * 3);
  const colors = new Uint8Array(buffer, header + count * 48, count * 3);
  const ids = new Uint32Array(buffer, header + count * 52, count);
  reds.forEach((red, i) => {
    new Uint32Array(buffer, 40 + 32 * i, 2).set([i + 1, 1]);
    new Float32Array(buffer, 48 + 32 * i, 6).set([i, 0, 0, i + 1, 1, 0]);
    positions.set([i, 0, 0, i + 1, 0, 0, i, 1, 0], i * 9);
    indices.set([i * 3, i * 3 + 1, i * 3 + 2], i * 3);
    colors.set([red, 120, 140], i * 3);
    ids[i] = i + 1;
  });
  return buffer;
}

describe("viewer core", () => {
  it("uses the original grouped indices and object IDs without changing the payload", () => {
    const payload = coloredObjects([200, 200, 100]);
    const original = payload.slice(0);
    const mesh = parseViewerMesh(payload).children[0] as THREE.Mesh;
    expect(mesh.geometry.index?.array.buffer).toBe(payload);
    expect(mesh.userData.volumObjectIds.buffer).toBe(payload);
    expect(mesh.geometry.boundsTree).toBeDefined();
    expect(new Uint8Array(payload)).toEqual(new Uint8Array(original));
  });

  it("groups interleaved colors stably and keeps face picking and shader IDs aligned", () => {
    const payload = coloredObjects([200, 100, 200, 100]);
    const mesh = parseViewerMesh(payload).children[0] as THREE.Mesh;
    expect(mesh.geometry.groups).toEqual([
      { start: 0, count: 6, materialIndex: 0 }, { start: 6, count: 6, materialIndex: 1 },
    ]);
    expect(Array.from(mesh.geometry.index!.array)).toEqual([0, 1, 2, 6, 7, 8, 3, 4, 5, 9, 10, 11]);
    expect(Array.from(mesh.userData.volumObjectIds)).toEqual([1, 3, 2, 4]);
    expect(Array.from(mesh.geometry.getAttribute("volum_object_id").array)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
    const hit = new THREE.Raycaster(new THREE.Vector3(2.2, 0.2, 1), new THREE.Vector3(0, 0, -1)).intersectObject(mesh)[0];
    expect(mesh.userData.volumObjectIds[hit.faceIndex!]).toBe(3);
  });

  it("keeps IDs above 255 and skips the picking tree for noninteractive views", () => {
    const payload = coloredObjects(Array(256).fill(200));
    const mesh = parseViewerMesh(payload, undefined, { buildBoundsTree: false }).children[0] as THREE.Mesh;
    expect(mesh.geometry.getAttribute("volum_object_id").getX(767)).toBe(256);
    expect(mesh.geometry.boundsTree).toBeUndefined();
  });

  it("normalizes geometry around the origin", () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 6));
    mesh.position.set(8, 4, 2);
    const normalized = normalizeObject(mesh);
    const box = new THREE.Box3().setFromObject(normalized);
    expect(box.getCenter(new THREE.Vector3()).length()).toBeLessThan(0.0001);
    expect(Math.max(...box.getSize(new THREE.Vector3()).toArray())).toBeCloseTo(2.4);
  });

  it("fits only visible mesh geometry", () => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2)));
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100));
    hidden.visible = false;
    group.add(hidden);
    expect(visibleObjectSphere(group)?.radius).toBeCloseTo(Math.sqrt(3));
  });

  it("maps source object bounds through normalization", () => {
    const source = new THREE.Group();
    source.userData.volumObjects = [{ id: 1, triangleCount: 1, bounds: [0, 0, 0, 2, 4, 6], dimensions: [2, 4, 6], center: [1, 2, 3] }];
    source.userData.volumSourceBounds = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(2, 4, 6));
    source.add(new THREE.Mesh(new THREE.BoxGeometry(2, 4, 6).translate(1, 2, 3)));
    const normalized = normalizeObject(source);
    expect(viewerObjectBounds(normalized, 1)?.isEmpty()).toBe(false);
  });
});
