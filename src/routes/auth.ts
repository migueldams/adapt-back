import { Router } from "express";
import { prisma } from "../lib/prisma";
import { verifyPassword, signToken, requireAuth } from "../lib/auth";

const router = Router();

router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) return res.status(400).json({ error: "Email et mot de passe requis." });
  const user = await prisma.user.findUnique({ where: { email: String(email).toLowerCase().trim() } });
  if (!user || !verifyPassword(password, user.passwordHash))
    return res.status(401).json({ error: "Identifiants incorrects." });
  if (!user.active) return res.status(403).json({ error: "Compte désactivé. Contactez l'administrateur." });
  const auth = { id: user.id, role: user.role as any, teacherId: user.teacherId, name: user.name };
  res.json({ token: signToken(auth), user: auth });
});

router.get("/me", requireAuth, (req, res) => res.json(req.user));

export default router;
