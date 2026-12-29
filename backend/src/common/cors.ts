// Private and loopback addresses, so a phone on the same network can open a development server.
const LOCAL = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|10\.[0-9.]+|192\.168\.[0-9.]+|172\.(?:1[6-9]|2[0-9]|3[0-1])\.[0-9.]+)(?::\d+)?$/;

/** Shared by HTTP and websockets. Reads the environment per call: .env loads after imports. */
export function allowOrigin(
  origin: string | undefined,
  callback: (error: Error | null, allow?: boolean) => void,
): void {
  const configured = (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim());
  const allowed =
    !origin ||
    configured.includes(origin) ||
    (process.env.NODE_ENV !== 'production' && LOCAL.test(origin));
  callback(null, allowed);
}
