import { Router } from "express";
import { prisma } from "../lib/prisma";

type ModelName = "teacher" | "subject" | "room" | "klass" | "timeslot" | "lesson";

interface CrudOptions {
  include?: Record<string, boolean | object>;
  orderBy?: object;
}

// Crée un routeur REST standard pour un modèle Prisma.
export function crudRouter(model: ModelName, opts: CrudOptions = {}): Router {
  const router = Router();
  const delegate = (prisma as any)[model];

  router.get("/", async (_req, res) => {
    const items = await delegate.findMany({ include: opts.include, orderBy: opts.orderBy });
    res.json(items);
  });

  router.get("/:id", async (req, res) => {
    const item = await delegate.findUnique({ where: { id: req.params.id }, include: opts.include });
    if (!item) return res.status(404).json({ error: "Introuvable." });
    res.json(item);
  });

  router.post("/", async (req, res) => {
    try {
      const item = await delegate.create({ data: req.body, include: opts.include });
      res.status(201).json(item);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  router.put("/:id", async (req, res) => {
    try {
      const item = await delegate.update({ where: { id: req.params.id }, data: req.body, include: opts.include });
      res.json(item);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  router.delete("/:id", async (req, res) => {
    try {
      await delegate.delete({ where: { id: req.params.id } });
      res.status(204).end();
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  return router;
}
