import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import { prisma } from "./prisma";

const SECRET = process.env.JWT_SECRET || "dev-secret-non-securise";
export type Role = "ADMIN" | "CHARGE" | "ENSEIGNANT";

export interface AuthUser { id: string; role: Role; teacherId: string | null; name: string; }

export function hashPassword(pw: string) { return bcrypt.hashSync(pw, 10); }
export function verifyPassword(pw: string, hash: string) { return bcrypt.compareSync(pw, hash); }
export function signToken(u: AuthUser) { return jwt.sign(u, SECRET, { expiresIn: "12h" }); }

// Étend Request avec l'utilisateur authentifié.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: AuthUser; } }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Authentification requise." });
  try {
    const payload = jwt.verify(header.slice(7), SECRET) as AuthUser;
    // Vérifie que le compte est toujours actif.
    const user = await prisma.user.findUnique({ where: { id: payload.id } });
    if (!user || !user.active) return res.status(401).json({ error: "Compte inactif ou introuvable." });
    req.user = { id: user.id, role: user.role as Role, teacherId: user.teacherId, name: user.name };
    next();
  } catch {
    return res.status(401).json({ error: "Session expirée. Reconnectez-vous." });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: "Authentification requise." });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: "Accès non autorisé pour votre rôle." });
    next();
  };
}
