// Distance from the venue, shown on check-ins: "85 m" up to 999 m, then "1.9 km".
export const formatDistance = (meters: number): string =>
  meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;

// One line for a check-in/check-out: how far from the venue, and whether that is
// inside the venue circle. Empty when the operation has no venue pin.
export const venueDistanceText = (meters?: number | null, outside?: boolean): string => {
  if (meters === undefined || meters === null) return '';
  return outside ? `${formatDistance(meters)} from venue - outside the area` : `${formatDistance(meters)} from venue - at the venue`;
};
