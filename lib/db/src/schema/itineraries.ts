import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";

export const itinerariesTable = pgTable("itineraries", {
  id: serial("id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  budgetBreakdown: text("budget_breakdown"),
  rating: text("rating"),
  ratingNote: text("rating_note"),
  approvedDays: text("approved_days"),
  generatedAt: timestamp("generated_at").defaultNow().notNull(),
});

export const insertItinerarySchema = createInsertSchema(itinerariesTable).omit({ id: true, generatedAt: true });
export type InsertItinerary = z.infer<typeof insertItinerarySchema>;
export type Itinerary = typeof itinerariesTable.$inferSelect;
