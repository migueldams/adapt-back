import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// Garantit l'existence de la ligne unique de réglages.
export async function getSettings() {
  let s = await prisma.settings.findUnique({ where: { id: 1 } });
  if (!s) s = await prisma.settings.create({ data: { id: 1 } });
  return s;
}

router.get("/", async (_req, res) => res.json(await getSettings()));

router.put("/", async (req, res) => {
  await getSettings();
  const allowed = [
    "enforceMorningForHeavy", "spreadSubjects", "compactDays",
    "allowTeacherAvailabilityEdit", "allowRoomRequests", "maxHoursPerDayPerClass", "catchUpBehind",
  ];
  const data: any = {};
  for (const k of allowed) if (k in (req.body ?? {})) data[k] = req.body[k];
  if ("maxHoursPerDayPerClass" in data) data.maxHoursPerDayPerClass = Number(data.maxHoursPerDayPerClass) || 0;
  const s = await prisma.settings.update({ where: { id: 1 }, data });
  res.json(s);
});

export default router;
