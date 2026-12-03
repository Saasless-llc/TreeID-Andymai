export interface Location {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface LocationResult {
  location: Location | null;
  /** Shown to the user when location is null. */
  note: string | null;
}

const GEO_TIMEOUT_MS = 10_000;

/** Never rejects: on any failure the record is still saved, with location null and a note (R7). */
export function getLocation(
  geo: Pick<Geolocation, 'getCurrentPosition'> | undefined,
  timeoutMs = GEO_TIMEOUT_MS,
): Promise<LocationResult> {
  if (!geo) {
    return Promise.resolve({ location: null, note: 'Saved without a location: this device does not provide one.' });
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: LocationResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(r);
    };
    // Backstop in case the browser never calls either callback (seen when a permission prompt is ignored).
    const timer = setTimeout(
      () => finish({ location: null, note: 'Saved without a location: finding your position took too long.' }),
      timeoutMs + 500,
    );
    try {
      geo.getCurrentPosition(
        (pos) =>
          finish({
            location: { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy },
            note: null,
          }),
        (err) => {
          const note =
            err.code === 1
              ? 'Saved without a location: location access was not allowed.'
              : err.code === 3
                ? 'Saved without a location: finding your position took too long.'
                : 'Saved without a location: your position is unavailable.';
          finish({ location: null, note });
        },
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
      );
    } catch {
      finish({ location: null, note: 'Saved without a location: your position is unavailable.' });
    }
  });
}
