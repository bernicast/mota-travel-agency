import { Router, type IRouter } from "express";
import healthRouter from "./health";
import profilesRouter from "./profiles";
import profilePreferencesRouter from "./profile-preferences";
import tripsRouter from "./trips";
import sharedRouter from "./shared";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/profiles", profilesRouter);
router.use("/profile", profilePreferencesRouter);
router.use("/trips", tripsRouter);
router.use("/shared", sharedRouter);

export default router;
