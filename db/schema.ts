import { sqliteTable, text, integer, index, primaryKey } from "drizzle-orm/sqlite-core";
export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  stamp: text("stamp").notNull(),
  data: text("data").notNull(),
  touched: integer("touched").notNull()
}, (r)=>[index("rooms_touch").on(r.touched)]);
export const results = sqliteTable("results", {
  guest: text("guest").notNull(),
  match: text("match").notNull(),
  win: integer("win").notNull(),
  score: integer("score").notNull(),
  draws: integer("draws").notNull(),
  blasts: integer("blasts").notNull(),
  tricks: integer("tricks").notNull(),
  review: text("review"),
  feedback: text("feedback"),
  finished: integer("finished")
}, (r)=>[primaryKey({columns:[r.guest,r.match]}),index("results_match").on(r.match),index("results_recent").on(r.guest,r.finished)]);
