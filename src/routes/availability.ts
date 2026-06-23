import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// Liste des créneaux disponibles d'un enseignant.
router.get("/:teacherId", async (req, res) => {
  const rows = await prisma.availability.findMany({
    where: { teacherId: req.params.teacherId },
    select: { timeslotId: true },
  });
  res.json(rows.map((r) => r.timeslotId));
});

// Disponibilité non saisie : enseignants à relancer (chargé/admin).
router.get("/missing-availability", async (_req, res) => {
  const all = await prisma.teacher.findMany({ include: { availabilities: true, user: true } });
  const missing = all.filter((t) => t.availabilities.length === 0);
  res.json(missing.map((t) => ({ id: t.id, name: t.name, type: t.type, email: t.user?.email ?? null })));
});

// Remplace l'ensemble des disponibilités d'un enseignant.
// body: { timeslotIds: string[] }
router.put("/:teacherId", async (req, res) => {
  const { teacherId } = req.params;
  const timeslotIds: string[] = req.body.timeslotIds ?? [];
  try {
    await prisma.$transaction([
      prisma.availability.deleteMany({ where: { teacherId } }),
      prisma.availability.createMany({
        data: timeslotIds.map((timeslotId) => ({ teacherId, timeslotId })),
        skipDuplicates: true,
      }),
    ]);
    res.json({ ok: true, count: timeslotIds.length });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

export default router;
