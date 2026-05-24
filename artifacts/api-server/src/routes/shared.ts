import { Router } from "express";
import { db } from "@workspace/db";
import { tripsTable, itinerariesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router = Router();

router.get("/:token", async (req, res) => {
  const { token } = req.params;

  if (!token || typeof token !== "string") {
    res.status(400).json({ error: "Invalid token" });
    return;
  }

  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.shareToken, token), eq(tripsTable.isShared, true)))
    .limit(1);

  if (!trip) {
    res.status(404).json({ error: "Not found or sharing disabled" });
    return;
  }

  const [itinerary] = await db
    .select()
    .from(itinerariesTable)
    .where(eq(itinerariesTable.tripId, trip.id))
    .limit(1);

  res.json({ trip, itinerary: itinerary ?? null });
});

export default router;
