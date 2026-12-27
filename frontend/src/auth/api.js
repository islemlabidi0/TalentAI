let accessToken = null; // kept in memory only, never in localStorage
let refreshing = null;

async function send(path, body, method) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "fetch",
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (data?.accessToken) accessToken = data.accessToken;
  return { res, data };
}

// one refresh at a time, because each refresh token works only once
export function refreshSession() {
  refreshing ??= send("/auth/refresh", undefined, "POST")
    .then(({ res, data }) => (res.ok ? data.user : null))
    .finally(() => (refreshing = null));
  return refreshing;
}

export async function api(path, body, method = body ? "POST" : "GET") {
  let { res, data } = await send(path, body, method);
  if (res.status === 401 && accessToken && (await refreshSession())) {
    ({ res, data } = await send(path, body, method));
  }
  if (!res.ok) throw new Error(data?.error ?? "Server error");
  return data;
}

export async function uploadFile(path, file) {
  const formData = new FormData();
  formData.append('cv', file);

  let res = await fetch(`/api${path}`, {
    method: 'POST',
    headers: {
      "X-Requested-With": "fetch",
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
    body: formData,
  });

  let data = await res.json().catch(() => ({}));
  
  // Try to refresh if unauthorized
  if (res.status === 401 && accessToken && (await refreshSession())) {
    res = await fetch(`/api${path}`, {
      method: 'POST',
      headers: {
        "X-Requested-With": "fetch",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: formData,
    });
    data = await res.json().catch(() => ({}));
  }

  if (!res.ok) throw new Error(data?.error ?? "Upload failed");
  return data;
}

export const clearToken = () => (accessToken = null);
