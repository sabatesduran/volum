import { Box3, MathUtils, Object3D, Vector3 } from "three";

export function modelBounds(object: Object3D) {
  const { volumSourceBounds, volumSourceObject } = object.userData;
  if (volumSourceBounds instanceof Box3 && volumSourceObject instanceof Object3D) {
    // The plate and the printable parts can share a mesh. Only frame the parts.
    volumSourceObject.updateWorldMatrix(true, false);
    return volumSourceBounds.clone().applyMatrix4(volumSourceObject.matrixWorld);
  }
  return new Box3().setFromObject(object);
}

export function cameraFrame(bounds: Box3, direction: Vector3, fov: number, width: number, height: number, includePlate = false) {
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), direction);
  if (right.lengthSq() < 1e-10) right.set(1, 0, 0);
  right.normalize();
  const up = new Vector3().crossVectors(direction, right);
  const half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
  const slope = Math.tan(MathUtils.degToRad(fov) / 2);
  const horizontal = slope * width / height * (includePlate ? 0.92 : 0.8);
  const vertical = slope * MathUtils.clamp(1 - 146 / height, 0.45, includePlate ? 0.86 : 0.76);

  // Fit each frustum plane separately. In perspective the nearest edge of a
  // tilted bed takes up more space than the far edge.
  let left = 0, rightEdge = 0, bottom = 0, top = 0;
  const corner = new Vector3();
  for (const x of [-half.x, half.x]) {
    for (const y of [-half.y, half.y]) {
      for (const z of [-half.z, half.z]) {
        corner.set(x, y, z);
        const depth = corner.dot(direction);
        const dx = corner.dot(right) / horizontal;
        const dy = corner.dot(up) / vertical;
        left = Math.max(left, depth - dx);
        rightEdge = Math.max(rightEdge, depth + dx);
        bottom = Math.max(bottom, depth - dy);
        top = Math.max(top, depth + dy);
      }
    }
  }
  const distance = Math.max(left + rightEdge, bottom + top) / 2;
  const target = bounds.getCenter(new Vector3())
    .addScaledVector(right, (rightEdge - left) * horizontal / 2)
    .addScaledVector(up, (top - bottom) * vertical / 2);
  return { distance, target };
}
