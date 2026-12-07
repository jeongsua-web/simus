// Matches ResetResultView and MoveResultView in the shared Unity camera.
// The overview uses a fixed angle, with the same ground-plane pan and zoom.
const yaw = -36 * Math.PI / 180;
const pitch = 55 * Math.PI / 180;
const sin = Math.sin(yaw);
const cos = Math.cos(yaw);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export type CameraMove = { panX?: number; panY?: number; zoom?: number; reset?: boolean };
export const initialCamera = { x: 44, z: 95, size: 120 };

export const frameWholeCity = { zoom: Math.log(120 / 190) };

// v003 sidewalk at SD_TrashCluster_01, centered at the overview camera's minimum size.
const trashPlacement = { x: -140.07, z: 134 };
const trashDx = trashPlacement.x - initialCamera.x;
const trashDz = trashPlacement.z - initialCamera.z;
export const frameTrashPlacement: CameraMove[] = [
  { reset: true },
  {
    panX: -(trashDx * cos - trashDz * sin) / (initialCamera.size * 2),
    panY: (trashDx * sin + trashDz * cos) / (initialCamera.size * 2),
  },
  { zoom: 1 }, { zoom: 1 }, { zoom: 1 },
];

export function moveOverview(camera: typeof initialCamera, move: CameraMove) {
  if (move.reset) return initialCamera;
  const right = -clamp(move.panX ?? 0, -1, 1) * camera.size * 2;
  const forward = clamp(move.panY ?? 0, -1, 1) * camera.size * 2;
  return {
    x: clamp(camera.x + right * cos + forward * sin, -215, 245),
    z: clamp(camera.z - right * sin + forward * cos, -160, 255),
    size: clamp(camera.size * Math.exp(-clamp(move.zoom ?? 0, -1, 1)), 12, 190),
  };
}

export function projectCitizen(camera: typeof initialCamera, point: number[], width: number, height: number) {
  const aspect = width / height;
  const size = camera.size * Math.max(1, 1.25 / aspect);
  const dx = point[0] - camera.x;
  const dz = point[2] - camera.z;
  const right = dx * cos - dz * sin;
  const up = (point[1] + 1.7) * Math.cos(pitch) - (dx * sin + dz * cos) * Math.sin(pitch);
  return { x: 50 + 50 * right / (size * aspect), y: 50 - 50 * up / size };
}
