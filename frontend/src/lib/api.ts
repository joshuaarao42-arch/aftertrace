import type { Issue } from "./types";

export interface FieldError {
  path: string;
  message: string;
}

export class ApiError extends Error {
  status: number;
  fields: FieldError[];
  issues: Issue[];

  constructor(status: number, message: string, fields: FieldError[] = [], issues: Issue[] = []) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.issues = issues;
  }
}

function parseDetail(status: number, body: unknown): ApiError {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return new ApiError(status, detail);
  if (detail && typeof detail === "object") {
    const d = detail as { message?: string; fields?: FieldError[]; issues?: Issue[] };
    let message = d.message || "Request failed.";
    if (d.fields?.length) message = `${message} ${d.fields.map((f) => (f.path ? `${f.path}: ${f.message}` : f.message)).join("; ")}`;
    return new ApiError(status, message, d.fields || [], d.issues || []);
  }
  if (status >= 500) return new ApiError(status, "The server could not complete the request. Please try again.");
  return new ApiError(status, `Request failed (${status}).`);
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const method = init.method || "GET";
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(method !== "GET" ? { "X-AfterTrace-Client": "web" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
      cache: "no-store",
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "Cannot reach the AFTERTRACE server. Check your connection and try again.");
  }
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!res.ok) {
    const err = parseDetail(res.status, body);
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/")) {
      window.dispatchEvent(new CustomEvent("aftertrace:unauthorized"));
    }
    throw err;
  }
  return body as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
