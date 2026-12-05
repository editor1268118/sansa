import path from "node:path";
import { createAdminServer, configFromEnv } from "./admin-server.mjs";

const server = createAdminServer({
  ...configFromEnv(),
  webRoot: path.resolve("dist"),
});
server.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "0.0.0.0",
  () => {
    console.log(
      `SANSA website and /admin listening on port ${server.address().port}`,
    );
  },
);
