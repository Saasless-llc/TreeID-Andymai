export type CameraState =
  | { ok: true; stream: MediaStream }
  | { ok: false; reason: 'insecure' | 'unsupported' | 'denied' | 'missing' | 'busy' | 'error'; message: string };

export interface CameraEnv {
  isSecureContext: boolean;
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'>;
}

const FALLBACK = 'You can choose or take a photo with the button below instead.';

export function cameraErrorMessage(reason: Exclude<CameraState, { ok: true }>['reason']): string {
  switch (reason) {
    case 'insecure':
      return `The camera needs a secure (https) connection. ${FALLBACK}`;
    case 'unsupported':
      return `This browser does not offer camera access. ${FALLBACK}`;
    case 'denied':
      return `Camera access was not allowed. To use the viewfinder, allow the camera in your browser settings. ${FALLBACK}`;
    case 'missing':
      return `No camera was found on this device. ${FALLBACK}`;
    case 'busy':
      return `The camera is in use by another app. ${FALLBACK}`;
    default:
      return `The camera could not be started. ${FALLBACK}`;
  }
}

function reasonFor(err: unknown): Exclude<CameraState, { ok: true }>['reason'] {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'error';
}

/** Asks for the rear camera. Never throws: failure returns a reason and a user-facing message (A4). */
export async function openCamera(env: CameraEnv): Promise<CameraState> {
  if (!env.isSecureContext) return { ok: false, reason: 'insecure', message: cameraErrorMessage('insecure') };
  if (!env.mediaDevices || typeof env.mediaDevices.getUserMedia !== 'function') {
    return { ok: false, reason: 'unsupported', message: cameraErrorMessage('unsupported') };
  }
  try {
    const stream = await env.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
      audio: false,
    });
    return { ok: true, stream };
  } catch (err) {
    const reason = reasonFor(err);
    return { ok: false, reason, message: cameraErrorMessage(reason) };
  }
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}
