import { Router } from "express";
import { prisma } from "../lib/prisma";
import { requireRole } from "../lib/auth";
import { getSettings } from "./settings";

const router = Router();

const include = { teacher: true, room: true, timeslot: true, klass: true };

// Liste (chargé/admin voient tout ; un enseignant ne voit que les siennes).
router.get("/", async (req, res) => {
  const where = req.user!.role === "ENSEIGNANT" ? { teacherId: req.user!.teacherId ?? "—" } : {};
  const items = await prisma.roomRequest.findMany({ where, include, orderBy: { createdAt: "desc" } });
  res.json(items);
});

// Création par un enseignant pour ses heures de TP.
router.post("/", async (req, res) => {
  if (req.user!.role === "ENSEIGNANT") {
    const settings = await getSettings();
    if (!settings.allowRoomRequests) return res.status(403).json({ error: "Les demandes de salle sont désactivées par l'administration." });
  }
  const { roomId, timeslotId, klassId, reason } = req.body ?? {};
  const teacherId = req.user!.role === "ENSEIGNANT" ? req.user!.teacherId : req.body.teacherId;
  if (!teacherId) return res.status(400).json({ error: "Aucun enseignant associé à ce compte." });
  if (!roomId || !timeslotId) return res.status(400).json({ error: "Salle et créneau requis." });
  try {
    const r = await prisma.roomRequest.create({
      data: { teacherId, roomId, timeslotId, klassId: klassId || null, reason: reason || "Travaux pratiques" },
      include,
    });
    res.status(201).json(r);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

// Décision (chargé/admin).
router.post("/:id/decision", requireRole("ADMIN", "CHARGE"), async (req, res) => {
  const status = req.body?.status;
  if (!["APPROUVE", "REFUSE"].includes(status)) return res.status(400).json({ error: "Décision invalide." });
  try { res.json(await prisma.roomRequest.update({ where: { id: req.params.id }, data: { status }, include })); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

router.delete("/:id", async (req, res) => {
  try { await prisma.roomRequest.delete({ where: { id: req.params.id } }); res.status(204).end(); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

export default router;
