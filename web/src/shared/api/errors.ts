/** An error reply from the server, with its HTTP status and readable message. */
export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/** Narrows errors caught at UI boundaries without assuming a thrown value is an Error. */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error ? error.message || fallback : fallback;
}

/** Identifies browser and platform errors whose `name` carries a stable meaning. */
export function hasErrorName(error: unknown, name: string): boolean {
  return error instanceof Error && error.name === name;
}

/** Fired when the server rejects a call as unauthenticated, so the app can bounce to login. */
export const UNAUTHORIZED_EVENT = 'ytm:unauthorized';
