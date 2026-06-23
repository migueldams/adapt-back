import { Router } from "express";
import PDFDocument from "pdfkit";
import { prisma } from "../lib/prisma";

const router = Router();
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];

interface Cell { subject: string; color: string; line2: string; line3: string; }

// Tinte une couleur hex vers une version claire (mélange avec blanc).
function tint(hex: string, amount = 0.82): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#EEF2F7";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

function drawGrid(doc: PDFKit.PDFDocument, title: string, subtitle: string,
  orders: { order: number; startTime: string; endTime: string }[],
  cellOf: (day: number, order: number) => Cell | null) {
  const left = doc.page.margins.left;
  const top = doc.page.margins.top;
  const width = doc.page.width - left - doc.page.margins.right;

  doc.fillColor("#1A2238").font("Helvetica-Bold").fontSize(16).text(title, left, top);
  doc.fillColor("#8C8676").font("Helvetica").fontSize(9).text(subtitle, { continued: false });
  const gridTop = doc.y + 8;

  const timeW = 64;
  const dayW = (width - timeW) / DAYS.length;
  const headH = 22;
  const rowH = Math.min(46, (doc.page.height - gridTop - headH - doc.page.margins.bottom) / Math.max(orders.length, 1));

  // En-tête des jours.
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#1A2238");
  DAYS.forEach((d, i) => {
    const x = left + timeW + i * dayW;
    doc.rect(x, gridTop, dayW, headH).fillColor("#F4F1EA").fill();
    doc.fillColor("#1A2238").text(d, x, gridTop + 6, { width: dayW, align: "center" });
  });

  // Lignes.
  orders.forEach((o, ri) => {
    const y = gridTop + headH + ri * rowH;
    doc.rect(left, y, timeW, rowH).fillColor("#FBFAF7").fill().strokeColor("#E3DDD0").lineWidth(0.5).rect(left, y, timeW, rowH).stroke();
    doc.fillColor("#586079").font("Courier").fontSize(8)
      .text(`${o.startTime}`, left + 4, y + rowH / 2 - 8, { width: timeW - 8, align: "right" })
      .text(`${o.endTime}`, left + 4, y + rowH / 2 + 1, { width: timeW - 8, align: "right" });

    DAYS.forEach((_, di) => {
      const x = left + timeW + di * dayW;
      doc.rect(x, y, dayW, rowH).strokeColor("#E3DDD0").lineWidth(0.5).stroke();
      const c = cellOf(di + 1, o.order);
      if (c) {
        doc.rect(x + 1, y + 1, dayW - 2, rowH - 2).fillColor(tint(c.color)).fill();
        doc.rect(x + 1, y + 1, 3, rowH - 2).fillColor(c.color).fill();
        doc.fillColor("#1A2238").font("Helvetica-Bold").fontSize(8.5).text(c.subject, x + 7, y + 5, { width: dayW - 10, ellipsis: true });
        doc.fillColor("#2C3650").font("Helvetica").fontSize(7.5).text(c.line2, x + 7, y + 17, { width: dayW - 10, ellipsis: true });
        doc.fillColor("#8C8676").font("Courier").fontSize(7).text(c.line3, x + 7, y + rowH - 12, { width: dayW - 10, ellipsis: true });
      }
    });
  });

  doc.fillColor("#8C8676").font("Helvetica").fontSize(7.5)
    .text("ADAPT-EDT", left, doc.page.height - doc.page.margins.bottom + 6, { width, align: "right" });
}

router.get("/pdf", async (req, res) => {
  const scope = String(req.query.scope ?? "all");
  const id = req.query.id ? String(req.query.id) : null;

  const run = await prisma.generationRun.findFirst({ orderBy: { createdAt: "desc" } });
  if (!run) return res.status(400).json({ error: "Aucun emploi du temps généré." });

  const sessions = await prisma.scheduledSession.findMany({
    where: { runId: run.id },
    include: { timeslot: true, room: true, lesson: { include: { klass: true, subject: true, teacher: true } } },
  });
  if (sessions.length === 0) return res.status(400).json({ error: "Emploi du temps vide." });

  const orderMap = new Map<number, { order: number; startTime: string; endTime: string }>();
  for (const s of sessions) if (!orderMap.has(s.timeslot.order)) orderMap.set(s.timeslot.order, { order: s.timeslot.order, startTime: s.timeslot.startTime, endTime: s.timeslot.endTime });
  const orders = [...orderMap.values()].sort((a, b) => a.order - b.order);

  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36 });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="emplois-du-temps.pdf"`);
  doc.pipe(res);

  function pageForClass(klassName: string, klassId: string) {
    drawGrid(doc, `Emploi du temps — ${klassName}`, `Généré le ${new Date(run!.createdAt).toLocaleDateString("fr-FR")}`, orders,
      (day, order) => {
        const s = sessions.find((x) => x.lesson.klassId === klassId && x.timeslot.day === day && x.timeslot.order === order);
        return s ? { subject: s.lesson.subject.name, color: s.lesson.subject.color, line2: s.lesson.teacher.name, line3: s.room.name } : null;
      });
  }
  function pageForTeacher(name: string, teacherId: string) {
    drawGrid(doc, `Emploi du temps — ${name}`, `Généré le ${new Date(run!.createdAt).toLocaleDateString("fr-FR")}`, orders,
      (day, order) => {
        const s = sessions.find((x) => x.lesson.teacherId === teacherId && x.timeslot.day === day && x.timeslot.order === order);
        return s ? { subject: s.lesson.subject.name, color: s.lesson.subject.color, line2: s.lesson.klass.name, line3: s.room.name } : null;
      });
  }

  if (scope === "klass" && id) {
    const k = await prisma.klass.findUnique({ where: { id } });
    if (k) pageForClass(k.name, k.id);
  } else if (scope === "teacher" && id) {
    const t = await prisma.teacher.findUnique({ where: { id } });
    if (t) pageForTeacher(t.name, t.id);
  } else {
    const klasses = await prisma.klass.findMany({ orderBy: { name: "asc" } });
    klasses.forEach((k, i) => { if (i > 0) doc.addPage(); pageForClass(k.name, k.id); });
  }

  doc.end();
});

export default router;
