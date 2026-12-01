export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: init.body instanceof FormData
      ? init.headers
      : { "Content-Type": "application/json", ...init.headers },
  });

  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const message =
      typeof payload === "object" && payload !== null && "error" in payload &&
      typeof payload.error === "object" && payload.error !== null && "message" in payload.error &&
      typeof payload.error.message === "string"
        ? payload.error.message
        : `Request failed (${response.status})`;
    const error = typeof payload === "object" && payload !== null && "error" in payload ? payload.error : null;
    const fields = typeof error === "object" && error !== null && "fields" in error ? error.fields : null;
    const details = typeof fields === "object" && fields !== null
      ? Object.entries(fields).flatMap(([field, values]) => Array.isArray(values)
        ? values.filter((value): value is string => typeof value === "string").map((value) => `${field}: ${value}`)
        : []).join(". ")
      : "";
    throw new ApiError(details || message, response.status);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
