import { pgTable, serial, text, timestamp, integer, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";

export const tripStageItinerariesTable = pgTable("trip_stage_itineraries", {
  id: serial("id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  stageIndex: integer("stage_index").notNull(),
  stageName: text("stage_name").notNull(),
  content: text("content").notNull().default(""),
  status: text("status").notNull().default("pending"),
  generatedAt: timestamp("generated_at"),
  approvedAt: timestamp("approved_at"),
}, (t) => [unique("uq_stage_itinerary_trip_idx").on(t.tripId, t.stageIndex)]);

export const insertTripStageItinerarySchema = createInsertSchema(tripStageItinerariesTable).omit({
  id: true,
  generatedAt: true,
  approvedAt: true,
});
export type InsertTripStageItinerary = z.infer<typeof insertTripStageItinerarySchema>;
export type TripStageItinerary = typeof tripStageItinerariesTable.$inferSelect;
