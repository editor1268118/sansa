import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { hashPassword } from "./admin-server.mjs";
const password = randomBytes(24).toString("base64url");
try {
  writeFileSync(
    ".env.admin.local",
    `ADMIN_USER=admin\nADMIN_PASSWORD_HASH=${hashPassword(password)}\nADMIN_ORIGINS=https://www.sansahospital.com,https://sansahospital.com,http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000\n`,
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Created .env.admin.local. Store this password in your password manager.",
  );
  console.log("Username: admin\nPassword:", password);
} catch (e) {
  if (e.code === "EEXIST")
    throw new Error(
      ".env.admin.local already exists. Keep your existing credentials or move it before creating new ones.",
    );
  throw e;
}
