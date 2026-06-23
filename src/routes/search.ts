import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// Recherche dans le dernier emploi du temps généré :
// "quel cours passe dans quelle classe à quel moment".
// q peut viser une matière, un enseignant, une classe ou une salle.
router.get("/", async (req, res) => {
  const q = String(req.query.q ?? "").trim().toLowerCase();
  if (!q) return res.json([]);
  const run = await prisma.generationRun.findFirst({ orderBy: { createdAt: "desc" } });
  if (!run) return res.json([]);
  const sessions = await prisma.scheduledSession.findMany({
    where: { runId: run.id },
    include: { timeslot: true, room: true, lesson: { include: { klass: true, subject: true, teacher: true } } },
  });
  const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
  const results = sessions
    .map((s) => ({
      day: s.timeslot.day, order: s.timeslot.order, dayLabel: DAYS[s.timeslot.day - 1],
      startTime: s.timeslot.startTime, endTime: s.timeslot.endTime,
      klass: s.lesson.klass.name, subject: s.lesson.subject.name, color: s.lesson.subject.color,
      teacher: s.lesson.teacher.name, room: s.room.name,
    }))
    .filter((r) =>
      r.subject.toLowerCase().includes(q) || r.teacher.toLowerCase().includes(q) ||
      r.klass.toLowerCase().includes(q) || r.room.toLowerCase().includes(q)
    )
    .sort((a, b) => a.day - b.day || a.order - b.order)
    .slice(0, 60);
  res.json(results);
});

export default router;
