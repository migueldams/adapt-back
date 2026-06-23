import { Router } from "express";
import multer from "multer";
import Papa from "papaparse";
import { prisma } from "../lib/prisma";

const upload = multer({ storage: multer.memoryStorage() });
const router = Router();

// Import d'enseignants depuis un CSV.
// Colonnes attendues : name,type,maxHoursPerWeek,otherSchools
// (type = PERMANENT | VACATAIRE). Démonstration de la voie "Import Excel/CSV".
router.post("/teachers", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Aucun fichier fourni." });
  const text = req.file.buffer.toString("utf-8");
  const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
  if (parsed.errors.length)
    return res.status(400).json({ error: "CSV invalide.", details: parsed.errors.slice(0, 3) });

  const rows = parsed.data as Record<string, string>[];
  let created = 0;
  const skipped: string[] = [];
  for (const row of rows) {
    const name = (row.name || row.nom || "").trim();
    if (!name) { skipped.push("ligne sans nom"); continue; }
    const type = (row.type || "PERMANENT").toUpperCase() === "VACATAIRE" ? "VACATAIRE" : "PERMANENT";
    const maxHoursPerWeek = parseInt(row.maxHoursPerWeek || row.charge || "24", 10) || 24;
    try {
      await prisma.teacher.create({ data: { name, type, maxHoursPerWeek, otherSchools: row.otherSchools || null } });
      created++;
    } catch {
      skipped.push(name);
    }
  }
  res.json({ created, skipped });
});

export default router;
