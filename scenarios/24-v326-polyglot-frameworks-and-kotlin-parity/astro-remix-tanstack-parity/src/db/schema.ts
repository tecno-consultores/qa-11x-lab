import { pgTable, serial } from "drizzle-orm/pg-core";

export const ghostTable = pgTable("ghost_table", {
  id: serial("id").primaryKey(),
});
