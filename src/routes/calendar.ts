import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

router.get("/", async (_req, res) => {
  const events = await prisma.calendarEvent.findMany({ orderBy: { startDate: "asc" } });
  res.json(events);
});

router.post("/", async (req, res) => {
  const { type, label, startDate, endDate } = req.body ?? {};
  if (!type || !label || !startDate) return res.status(400).json({ error: "Type, libellé et date de début requis." });
  try {
    const ev = await prisma.calendarEvent.create({
      data: { type, label, startDate: new Date(startDate), endDate: endDate ? new Date(endDate) : null },
    });
    res.status(201).json(ev);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

router.put("/:id", async (req, res) => {
  const { type, label, startDate, endDate } = req.body ?? {};
  const data: any = {};
  if (type) data.type = type;
  if (label) data.label = label;
  if (startDate) data.startDate = new Date(startDate);
  if ("endDate" in (req.body ?? {})) data.endDate = endDate ? new Date(endDate) : null;
  try { res.json(await prisma.calendarEvent.update({ where: { id: req.params.id }, data })); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

router.delete("/:id", async (req, res) => {
  try { await prisma.calendarEvent.delete({ where: { id: req.params.id } }); res.status(204).end(); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

export default router;
