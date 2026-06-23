import { Router } from "express";
import { prisma } from "../lib/prisma";
import { generate } from "../engine/solver";
import { SolverInput } from "../engine/types";
import { getSettings } from "./settings";

const router = Router();

// Lance une génération à partir du référentiel courant.
router.post("/", async (req, res) => {
  try {
    const degradedMode = !!req.body?.degradedMode;
    const attempts = Math.max(1, Math.min(8, Number(req.body?.attempts) || 4));
    const [teachers, subjects, rooms, classes, slots, lessons, avail, settings, approved] = await Promise.all([
      prisma.teacher.findMany(),
      prisma.subject.findMany(),
      prisma.room.findMany(),
      prisma.klass.findMany(),
      prisma.timeslot.findMany({ orderBy: [{ day: "asc" }, { order: "asc" }] }),
      prisma.lesson.findMany({ include: { program: true } }),
      prisma.availability.findMany(),
      getSettings(),
      prisma.roomRequest.findMany({ where: { status: "APPROUVE" } }),
    ]);

    if (lessons.length === 0)
      return res.status(400).json({ error: "Aucun cours défini. Ajoutez des cours avant de générer." });
    if (slots.length === 0)
      return res.status(400).json({ error: "Aucun créneau défini. Définissez la grille horaire d'abord." });

    const availByTeacher = new Map<string, Set<string>>();
    for (const a of avail) {
      if (!availByTeacher.has(a.teacherId)) availByTeacher.set(a.teacherId, new Set());
      availByTeacher.get(a.teacherId)!.add(a.timeslotId);
    }

    // Demandes de salle approuvées => occupations imposées.
    const fixedRoomSlots: string[] = [];
    const fixedTeacherSlots: string[] = [];
    const fixedClassSlots: string[] = [];
    for (const r of approved) {
      fixedRoomSlots.push(`${r.roomId}|${r.timeslotId}`);
      fixedTeacherSlots.push(`${r.teacherId}|${r.timeslotId}`);
      if (r.klassId) fixedClassSlots.push(`${r.klassId}|${r.timeslotId}`);
    }

    // Rattrapage optionnel : +1h aux cours nettement en retard (cahier de texte).
    const catchUp = (l: any): number => {
      const total = l.program?.length ?? 0;
      if (!settings.catchUpBehind || total === 0) return l.hoursPerWeek;
      const done = l.program.filter((p: any) => p.done).length;
      return done / total < 0.5 && total >= 4 ? l.hoursPerWeek + 1 : l.hoursPerWeek;
    };

    const input: SolverInput = {
      teachers: teachers.map((t) => ({
        id: t.id, name: t.name, maxHoursPerWeek: t.maxHoursPerWeek,
        availableSlotIds: availByTeacher.get(t.id) ?? new Set(),
      })),
      subjects: subjects.map((s) => ({
        id: s.id, name: s.name, cognitiveLoad: s.cognitiveLoad,
        requiresRoomType: (s.requiresRoomType as any) ?? null,
      })),
      rooms: rooms.map((r) => ({ id: r.id, name: r.name, capacity: r.capacity, type: r.type as any })),
      classes: classes.map((c) => ({ id: c.id, name: c.name, size: c.size })),
      slots: slots.map((s) => ({ id: s.id, day: s.day, order: s.order, period: s.period as any })),
      lessons: lessons.map((l) => ({
        id: l.id, klassId: l.klassId, subjectId: l.subjectId, teacherId: l.teacherId, hoursPerWeek: catchUp(l),
      })),
      options: {
        enforceMorningForHeavy: settings.enforceMorningForHeavy,
        spreadSubjects: settings.spreadSubjects,
        compactDays: settings.compactDays,
        maxHoursPerDayPerClass: settings.maxHoursPerDayPerClass,
        degradedMode, attempts,
      },
      fixedRoomSlots, fixedTeacherSlots, fixedClassSlots,
    };

    const out = generate(input);

    const run = await prisma.generationRun.create({
      data: {
        status: out.status,
        placed: out.stats.placed,
        total: out.stats.total,
        gaps: out.stats.gaps,
        morningRatio: out.stats.morningRatio,
        unplaced: out.unplaced,
        relaxations: out.relaxations,
        sessions: {
          create: out.placements.map((p) => ({
            lessonId: p.lessonId, timeslotId: p.timeslotId, roomId: p.roomId,
          })),
        },
      },
    });

    res.json({ runId: run.id, status: out.status, stats: out.stats, unplaced: out.unplaced, relaxations: out.relaxations });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Dernière génération (résumé).
router.get("/latest", async (_req, res) => {
  const run = await prisma.generationRun.findFirst({ orderBy: { createdAt: "desc" } });
  if (!run) return res.json(null);
  res.json(run);
});

// Détail complet d'un emploi du temps généré (toutes les séances enrichies).
router.get("/:runId/sessions", async (req, res) => {
  const sessions = await prisma.scheduledSession.findMany({
    where: { runId: req.params.runId },
    include: {
      timeslot: true,
      room: true,
      lesson: { include: { klass: true, subject: true, teacher: true } },
    },
  });
  const flat = sessions.map((s) => ({
    id: s.id,
    day: s.timeslot.day,
    order: s.timeslot.order,
    startTime: s.timeslot.startTime,
    endTime: s.timeslot.endTime,
    period: s.timeslot.period,
    room: s.room.name,
    roomId: s.roomId,
    klass: s.lesson.klass.name,
    klassId: s.lesson.klassId,
    subject: s.lesson.subject.name,
    color: s.lesson.subject.color,
    teacher: s.lesson.teacher.name,
    teacherId: s.lesson.teacherId,
  }));
  res.json(flat);
});

export default router;
