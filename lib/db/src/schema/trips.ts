import { pgTable, serial, text, timestamp, integer, real, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const tripsTable = pgTable("trips", {
  id: serial("id").primaryKey(),
  clerkUserId: text("clerk_user_id").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull().default("draft"),
  destinations: text("destinations").notNull(),
  departureLocation: text("departure_location"),
  departureTime: text("departure_time"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  numDays: integer("num_days"),
  numTravelers: integer("num_travelers").notNull().default(1),
  travelerRelationship: text("traveler_relationship"),
  budgetPerPerson: real("budget_per_person"),
  currency: text("currency").default("EUR"),
  interests: text("interests"),
  transportModes: text("transport_modes"),
  ownVehicle: text("own_vehicle"),
  accommodationType: text("accommodation_type"),
  specificAccommodation: text("specific_accommodation"),
  accommodationLocationPrefs: text("accommodation_location_prefs"),
  accommodationRequirements: text("accommodation_requirements"),
  restaurantPreferences: text("restaurant_preferences"),
  travelerDetails: text("traveler_details"),
  travelWithPets: boolean("travel_with_pets").notNull().default(false),
  petsDetails: text("pets_details"),
  mustSeeLocations: text("must_see_locations"),
  stages: text("stages"),
  shareToken: text("share_token").unique(),
  isShared: boolean("is_shared").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertTripSchema = createInsertSchema(tripsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertTrip = z.infer<typeof insertTripSchema>;
export type Trip = typeof tripsTable.$inferSelect;
