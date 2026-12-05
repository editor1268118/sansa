import { createReadStream, realpathSync } from "node:fs";
import { stat, realpath } from "node:fs/promises";
import path from "node:path";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".woff2": "font/woff2",
};

export function createStaticHandler(directory) {
  const root = realpathSync(directory);
  return async (req, res) => {
    const end = (status) => {
      res.writeHead(status);
      res.end();
    };
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!["GET", "HEAD"].includes(req.method)) {
      res.setHeader("Allow", "GET, HEAD");
      return end(405);
    }
    let pathname;
    try {
      pathname = decodeURIComponent(
        new URL(req.url, "http://localhost").pathname,
      );
    } catch {
      return end(400);
    }
    if (
      pathname.includes("\0") ||
      pathname.includes("\\") ||
      pathname.split("/").some((part) => part.startsWith("."))
    )
      return end(404);
    const admin = pathname === "/admin" || pathname.startsWith("/admin/");
    if (admin) res.setHeader("X-Robots-Tag", "noindex, nofollow");
    let filename = path.resolve(root, "." + pathname);
    if (filename !== root && !filename.startsWith(root + path.sep))
      return end(404);
    try {
      let info = await stat(filename).catch(() => null);
      if (info?.isDirectory()) {
        filename = path.join(filename, "index.html");
        info = await stat(filename).catch(() => null);
      }
      if (!info?.isFile()) {
        if (
          path.extname(pathname) ||
          pathname.startsWith("/assets/") ||
          pathname.startsWith("/media/") ||
          pathname.startsWith("/api/")
        )
          return end(404);
        filename = path.join(root, "index.html");
      }
      const resolved = await realpath(filename);
      if (!resolved.startsWith(root + path.sep)) return end(404);
      const size = (await stat(resolved)).size;
      res.setHeader(
        "Content-Type",
        types[path.extname(resolved).toLowerCase()] ||
          "application/octet-stream",
      );
      res.setHeader("Content-Length", size);
      res.setHeader(
        "Cache-Control",
        admin
          ? "no-store"
          : pathname.startsWith("/assets/")
            ? "public, max-age=31536000, immutable"
            : "no-cache",
      );
      res.writeHead(200);
      if (req.method === "HEAD") return res.end();
      createReadStream(resolved)
        .on("error", () => res.destroy())
        .pipe(res);
    } catch {
      return end(404);
    }
  };
}
