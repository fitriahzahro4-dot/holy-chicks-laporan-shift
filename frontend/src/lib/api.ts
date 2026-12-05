const RAW_BASE =
  import.meta.env.VITE_BACKEND_URL ||
  import.meta.env.VITE_API_URL ||
  "/api";

const BASE = RAW_BASE.replace(/\/+$/, "");

async function request(path: string, init: RequestInit = {}) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const res = await fetch(`${BASE}${cleanPath}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  return res.text();
}

export function apiGet(path: string) {
  return request(path, { method: "GET" });
}

export function apiPost(path: string, body?: unknown) {
  return request(path, {
    method: "POST",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiDelete(path: string) {
  return request(path, { method: "DELETE" });
}
