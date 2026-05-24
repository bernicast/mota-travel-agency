import { pgTable, serial, text, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const profilesTable = pgTable("profiles", {
  id: serial("id").primaryKey(),
  clerkUserId: text("clerk_user_id").notNull().unique(),
  fullName: text("full_name"),
  email: text("email"),
  // Travel preferences
  travelerRelationship: text("traveler_relationship"),
  numTravelers: integer("num_travelers"),
  interests: text("interests"),
  transportModes: text("transport_modes"),
  ownVehicle: text("own_vehicle"),
  accommodationType: text("accommodation_type"),
  accommodationRequirements: text("accommodation_requirements"),
  restaurantPreferences: text("restaurant_preferences"),
  travelWithPets: boolean("travel_with_pets"),
  petSpecies: text("pet_species"),
  petCount: integer("pet_count"),
  petWeight: text("pet_weight"),
  petOtherDetails: text("pet_other_details"),
  travelerDetails: text("traveler_details"),
  otherConsiderations: text("other_considerations"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertProfileSchema = createInsertSchema(profilesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertProfile = z.infer<typeof insertProfileSchema>;
export type Profile = typeof profilesTable.$inferSelect;
