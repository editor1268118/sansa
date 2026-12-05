// Website, dashboard and tracking always share the current origin.
export const adminApiBase = "";
export async function adminRequest(path, options = {}) {
  const response = await fetch(`${adminApiBase}/admin-api${path}`, {
    credentials: "include",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data.error ||
        "Dashboard server is unavailable. Check the backend connection.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}
