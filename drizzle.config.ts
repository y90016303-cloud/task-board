import { defineConfig } from "drizzle-kit";

export default defineConfig({
  out: "./infrastructure/drizzle",
  schema: "./src/data/db/schema.ts",
  dialect: "sqlite",
});
