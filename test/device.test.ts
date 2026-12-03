import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { cameraErrorMessage, openCamera, stopStream } from '../src/camera.ts';
import { getLocation } from '../src/geo.ts';
import { createIndexedDbStore } from '../src/records.ts';
import type { TreeRecord } from '../src/records.ts';

describe('openCamera (A4 fallback)', () => {
  const stream = { getTracks: () => [] } as unknown as MediaStream;

  it('requests the rear camera and returns the stream', async () => {
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const r = await openCamera({ isSecureContext: true, mediaDevices: { getUserMedia } });
    expect(r).toEqual({ ok: true, stream });
    expect(getUserMedia.mock.calls[0][0].video.facingMode).toEqual({ ideal: 'environment' });
  });

  it('does not ask for the camera on an insecure page', async () => {
    const getUserMedia = vi.fn();
    const r = await openCamera({ isSecureContext: false, mediaDevices: { getUserMedia } });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toBe('insecure');
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('reports a browser without mediaDevices as unsupported', async () => {
    const r = await openCamera({ isSecureContext: true });
    expect(!r.ok && r.reason).toBe('unsupported');
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'missing'],
    ['OverconstrainedError', 'missing'],
    ['NotReadableError', 'busy'],
    ['TypeError', 'error'],
  ])('maps %s to %s with a message offering the file fallback', async (name, reason) => {
    const getUserMedia = vi.fn().mockRejectedValue(Object.assign(new Error(name), { name }));
    const r = await openCamera({ isSecureContext: true, mediaDevices: { getUserMedia } });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe(reason);
      expect(r.message).toBe(cameraErrorMessage(r.reason));
      expect(r.message).toContain('choose or take a photo');
    }
  });

  it('stops every track when leaving the camera screen', () => {
    const stop = vi.fn();
    stopStream({ getTracks: () => [{ stop }, { stop }] } as unknown as MediaStream);
    expect(stop).toHaveBeenCalledTimes(2);
    expect(() => stopStream(null)).not.toThrow();
  });
});

describe('getLocation (R7)', () => {
  const pos = { coords: { latitude: 51.5, longitude: -0.12, accuracy: 8 } } as GeolocationPosition;

  it('returns coordinates on success', async () => {
    const geo = { getCurrentPosition: vi.fn((ok: PositionCallback) => ok(pos)) };
    expect(await getLocation(geo)).toEqual({ location: { latitude: 51.5, longitude: -0.12, accuracy: 8 }, note: null });
    expect(geo.getCurrentPosition.mock.calls[0][2]).toMatchObject({ timeout: 10_000 });
  });

  it.each([
    [1, 'not allowed'],
    [2, 'unavailable'],
    [3, 'took too long'],
  ])('error code %i saves with null location and a note', async (code, text) => {
    const geo = {
      getCurrentPosition: (_ok: PositionCallback, err?: PositionErrorCallback | null) =>
        err?.({ code, message: '' } as GeolocationPositionError),
    };
    const r = await getLocation(geo);
    expect(r.location).toBeNull();
    expect(r.note).toContain(text);
  });

  it('handles no geolocation API', async () => {
    const r = await getLocation(undefined);
    expect(r.location).toBeNull();
    expect(r.note).toMatch(/does not provide/);
  });

  it('resolves via the backstop when the browser never answers', async () => {
    vi.useFakeTimers();
    try {
      const p = getLocation({ getCurrentPosition: () => {} }, 1000);
      await vi.advanceTimersByTimeAsync(1600);
      const r = await p;
      expect(r.location).toBeNull();
      expect(r.note).toMatch(/too long/);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('IndexedDB record store (R6, R8, A2)', () => {
  const rec = (id: string, createdAt: string): TreeRecord => ({
    id,
    createdAt,
    species: 'Synthetic species A',
    resultLines: ['Most likely species: Synthetic species A. Overall confidence: 50%', 'Match on bark: 50%'],
    photos: [{ feature: 'bark', dataUrl: 'data:image/jpeg;base64,AAAA' }],
    extraPhotos: ['data:image/jpeg;base64,BBBB'],
    notes: 'By the gate',
    location: null,
    locationNote: 'Saved without a location: location access was not allowed.',
  });

  it('adds, gets, lists newest first, and updates records', async () => {
    const store = createIndexedDbStore(new IDBFactory());
    expect(await store.list()).toEqual([]);
    await store.add(rec('1', '2026-01-01T00:00:00.000Z'));
    await store.add(rec('2', '2026-02-01T00:00:00.000Z'));
    expect((await store.list()).map((r) => r.id)).toEqual(['2', '1']);
    expect(await store.get('1')).toEqual(rec('1', '2026-01-01T00:00:00.000Z'));
    await store.update({ ...rec('1', '2026-01-01T00:00:00.000Z'), notes: 'Changed' });
    expect((await store.get('1'))?.notes).toBe('Changed');
    expect(await store.get('missing')).toBeUndefined();
  });

  it('rejects a duplicate id on add', async () => {
    const store = createIndexedDbStore(new IDBFactory());
    await store.add(rec('1', '2026-01-01T00:00:00.000Z'));
    await expect(store.add(rec('1', '2026-01-01T00:00:00.000Z'))).rejects.toBeTruthy();
  });
});
