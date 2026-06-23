import { Router } from "express";
import { prisma } from "../lib/prisma";
import { hashPassword } from "../lib/auth";

const router = Router();

// Ne jamais renvoyer le hash.
const safe = (u: any) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, teacherId: u.teacherId, teacher: u.teacher });

router.get("/", async (_req, res) => {
  const users = await prisma.user.findMany({ orderBy: { name: "asc" }, include: { teacher: true } });
  res.json(users.map(safe));
});

router.post("/", async (req, res) => {
  const { name, email, password, role, teacherId } = req.body ?? {};
  if (!name || !email || !password) return res.status(400).json({ error: "Nom, email et mot de passe requis." });
  try {
    const u = await prisma.user.create({
      data: {
        name, email: String(email).toLowerCase().trim(), passwordHash: hashPassword(password),
        role: role ?? "ENSEIGNANT", teacherId: teacherId || null,
      },
      include: { teacher: true },
    });
    res.status(201).json(safe(u));
  } catch (e: any) {
    res.status(400).json({ error: e.code === "P2002" ? "Cet email est déjà utilisé." : e.message });
  }
});

router.put("/:id", async (req, res) => {
  const { name, email, password, role, active, teacherId } = req.body ?? {};
  const data: any = {};
  if (name !== undefined) data.name = name;
  if (email !== undefined) data.email = String(email).toLowerCase().trim();
  if (role !== undefined) data.role = role;
  if (active !== undefined) data.active = active;
  if (teacherId !== undefined) data.teacherId = teacherId || null;
  if (password) data.passwordHash = hashPassword(password);
  try {
    const u = await prisma.user.update({ where: { id: req.params.id }, data, include: { teacher: true } });
    res.json(safe(u));
  } catch (e: any) {
    res.status(400).json({ error: e.code === "P2002" ? "Cet email est déjà utilisé." : e.message });
  }
});

router.delete("/:id", async (req, res) => {
  try { await prisma.user.delete({ where: { id: req.params.id } }); res.status(204).end(); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

export default router;
