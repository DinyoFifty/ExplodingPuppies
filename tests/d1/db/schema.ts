import { sqliteTable, text, integer, index, primaryKey } from "drizzle-orm/sqlite-core";
export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  version: integer("version").notNull().default(1),
  stamp: text("stamp").notNull(),
  data: text("data").notNull(),
  touched: integer("touched").notNull(),
  expiresAt: integer("expires_at"),
  checkpoint: text("checkpoint"),
  presence: text("presence"),
  quarantined: integer("quarantined").notNull().default(0)
}, (r)=>[index("rooms_touch").on(r.touched),index("rooms_expiry").on(r.expiresAt)]);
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

// Use the same hashed guest key as results. Room expiry never owns a profile.
export const playerProfiles = sqliteTable("player_profiles", {
  guest: text("guest").primaryKey(),
  nickname: text("nickname").notNull(),
  avatarId: integer("avatar_id").notNull()
});

export const roomDismissals = sqliteTable("room_dismissals", {
  code: text("code").notNull().references(() => rooms.code, { onDelete: "cascade" }),
  guest: text("guest").notNull()
}, (r) => [primaryKey({ columns: [r.code, r.guest] })]);

// Independently writable, including for guests who have no nickname yet.
export const playerPreferences = sqliteTable("player_preferences", {
  guest: text("guest").primaryKey(),
  settings: text("settings").notNull()
});

// Per-subject counters survive Worker restarts. No names, addresses or guest keys.
export const gameLimits = sqliteTable("game_limits", {
  subject: text("subject").primaryKey(),
  bucket: integer("bucket").notNull(),
  hits: integer("hits").notNull()
}, t => [index("game_limits_bucket").on(t.bucket)]);
