import { Router } from "express";
import { prisma } from "../lib/prisma";
import { getSettings } from "./settings";

const router = Router();

function teacherId(req: any): string | null { return req.user?.teacherId ?? null; }

// Disponibilités de l'enseignant connecté.
router.get("/availability", async (req, res) => {
  const tid = teacherId(req);
  if (!tid) return res.json([]);
  const rows = await prisma.availability.findMany({ where: { teacherId: tid }, select: { timeslotId: true } });
  res.json(rows.map((r) => r.timeslotId));
});

router.put("/availability", async (req, res) => {
  const tid = teacherId(req);
  if (!tid) return res.status(400).json({ error: "Aucun enseignant associé à ce compte." });
  const settings = await getSettings();
  if (!settings.allowTeacherAvailabilityEdit)
    return res.status(403).json({ error: "La saisie des disponibilités est désactivée par l'administrateur." });
  const ids: string[] = req.body?.timeslotIds ?? [];
  await prisma.$transaction([
    prisma.availability.deleteMany({ where: { teacherId: tid } }),
    prisma.availability.createMany({ data: ids.map((timeslotId) => ({ teacherId: tid, timeslotId })), skipDuplicates: true }),
  ]);
  res.json({ ok: true, count: ids.length });
});

// Cours de l'enseignant connecté.
router.get("/lessons", async (req, res) => {
  const tid = teacherId(req);
  if (!tid) return res.json([]);
  const lessons = await prisma.lesson.findMany({
    where: { teacherId: tid }, include: { klass: true, subject: true }, orderBy: { createdAt: "asc" },
  });
  res.json(lessons);
});

// Emploi du temps de l'enseignant connecté (dernier généré).
router.get("/timetable", async (req, res) => {
  const tid = teacherId(req);
  if (!tid) return res.json({ run: null, sessions: [] });
  const run = await prisma.generationRun.findFirst({ orderBy: { createdAt: "desc" } });
  if (!run) return res.json({ run: null, sessions: [] });
  const sessions = await prisma.scheduledSession.findMany({
    where: { runId: run.id, lesson: { teacherId: tid } },
    include: { timeslot: true, room: true, lesson: { include: { klass: true, subject: true } } },
  });
  res.json({
    run,
    sessions: sessions.map((s) => ({
      day: s.timeslot.day, order: s.timeslot.order, startTime: s.timeslot.startTime, endTime: s.timeslot.endTime,
      klass: s.lesson.klass.name, subject: s.lesson.subject.name, color: s.lesson.subject.color, room: s.room.name,
    })),
  });
});

export default router;
