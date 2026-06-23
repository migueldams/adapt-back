import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// Vérifie qu'un enseignant agit sur son propre cours (admin/chargé : tout permis).
async function canTouchLesson(req: any, lessonId: string): Promise<boolean> {
  if (req.user.role !== "ENSEIGNANT") return true;
  const l = await prisma.lesson.findUnique({ where: { id: lessonId } });
  return !!l && l.teacherId === req.user.teacherId;
}

// Éléments de programme d'un cours, dans l'ordre.
router.get("/lesson/:lessonId", async (req, res) => {
  const items = await prisma.programItem.findMany({ where: { lessonId: req.params.lessonId }, orderBy: { order: "asc" } });
  res.json(items);
});

router.post("/", async (req, res) => {
  const { lessonId, title, order } = req.body ?? {};
  if (!lessonId || !title) return res.status(400).json({ error: "Cours et titre requis." });
  if (!(await canTouchLesson(req, lessonId))) return res.status(403).json({ error: "Ce cours ne vous appartient pas." });
  const count = await prisma.programItem.count({ where: { lessonId } });
  const item = await prisma.programItem.create({ data: { lessonId, title, order: order ?? count + 1 } });
  res.status(201).json(item);
});

// Mise à jour (typiquement : cocher « fait » en fin de cours, avec une note).
router.put("/:id", async (req, res) => {
  const existing = await prisma.programItem.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Introuvable." });
  if (!(await canTouchLesson(req, existing.lessonId))) return res.status(403).json({ error: "Action non autorisée." });
  const { title, order, done, notes } = req.body ?? {};
  const data: any = {};
  if (title !== undefined) data.title = title;
  if (order !== undefined) data.order = order;
  if (notes !== undefined) data.notes = notes;
  if (done !== undefined) { data.done = done; data.doneDate = done ? new Date() : null; }
  res.json(await prisma.programItem.update({ where: { id: req.params.id }, data }));
});

router.delete("/:id", async (req, res) => {
  const existing = await prisma.programItem.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).end();
  if (!(await canTouchLesson(req, existing.lessonId))) return res.status(403).json({ error: "Action non autorisée." });
  await prisma.programItem.delete({ where: { id: req.params.id } });
  res.status(204).end();
});

// Progression par cours (et signal de retard) — alimente le tableau de bord pédagogique.
router.get("/progression", async (_req, res) => {
  const lessons = await prisma.lesson.findMany({ include: { klass: true, subject: true, teacher: true, program: true } });
  const rows = lessons
    .filter((l) => l.program.length > 0)
    .map((l) => {
      const total = l.program.length;
      const done = l.program.filter((p) => p.done).length;
      const ratio = total ? done / total : 0;
      return {
        lessonId: l.id, klass: l.klass.name, subject: l.subject.name, teacher: l.teacher.name,
        color: l.subject.color, done, total, ratio: Math.round(ratio * 100) / 100,
        behind: total >= 4 && ratio < 0.5, // indicateur simple
      };
    });
  res.json(rows);
});

export default router;
