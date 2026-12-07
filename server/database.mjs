import { createStore } from "./store.mjs";
import { createMysqlStore } from "./mysql-store.mjs";

export async function createConfiguredStore(config) {
  if (config.databaseDriver === "mysql") return createMysqlStore(config.mysql);
  if (config.databaseDriver === "sqlite") return createStore(config.database);
  throw new Error("ADMIN_DB_DRIVER must be mysql or sqlite.");
}
