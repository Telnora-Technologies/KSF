// Groups map points that are close together into one bubble, so a crowded venue
// stays readable. A plain grid: every point falls in a cell of cellLat x cellLng
// degrees, and a cell with several points becomes one group. Points far apart
// stay on their own. No library needed, and the same code runs on phone and web.
export interface MapPoint {
  latitude: number;
  longitude: number;
}

export interface MapGroup<T extends MapPoint> {
  items: T[];
  latitude: number; // centre of the group
  longitude: number;
}

export function groupNearby<T extends MapPoint>(points: T[], cellLat: number, cellLng: number): MapGroup<T>[] {
  if (!(cellLat > 0) || !(cellLng > 0)) {
    return points.map((p) => ({ items: [p], latitude: p.latitude, longitude: p.longitude }));
  }
  const cells = new Map<string, T[]>();
  for (const p of points) {
    const key = `${Math.floor(p.latitude / cellLat)}:${Math.floor(p.longitude / cellLng)}`;
    const bucket = cells.get(key);
    if (bucket) bucket.push(p);
    else cells.set(key, [p]);
  }
  return Array.from(cells.values()).map((items) => ({
    items,
    latitude: items.reduce((s, p) => s + p.latitude, 0) / items.length,
    longitude: items.reduce((s, p) => s + p.longitude, 0) / items.length,
  }));
}