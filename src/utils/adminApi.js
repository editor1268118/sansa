// Website, dashboard and tracking always share the current origin.
export const adminApiBase = "";
export async function adminRequest(path, options = {}) {
  const response = await fetch(`${adminApiBase}/admin-api${path}`, {
    credentials: "include",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The admin backend is not reachable on this website. The hosting service must run npm start to enable login and statistics.");
  }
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
