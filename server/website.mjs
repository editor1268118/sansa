import path from "node:path";
import { createAdminServer, configFromEnv } from "./admin-server.mjs";
import { createConfiguredStore } from "./database.mjs";

const config = configFromEnv();
const server = createAdminServer({
  ...config,
  store: await createConfiguredStore(config),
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
