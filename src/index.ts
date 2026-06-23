import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { crudRouter } from "./routes/crud";
import availabilityRouter from "./routes/availability";
import generateRouter from "./routes/generate";
import importRouter from "./routes/import";
import authRouter from "./routes/auth";
import usersRouter from "./routes/users";
import settingsRouter from "./routes/settings";
import calendarRouter from "./routes/calendar";
import roomRequestsRouter from "./routes/roomRequests";
import programRouter from "./routes/program";
import searchRouter from "./routes/search";
import exportRouter from "./routes/export";
import meRouter from "./routes/me";
import { requireAuth, requireRole, Role } from "./lib/auth";

const app = express();
app.use(cors());
app.use(express.json());

// Lecture ouverte aux comptes connectés ; écriture réservée à certains rôles.
function writeGuard(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) =>
    req.method === "GET" ? next() : requireRole(...roles)(req, res, next);
}

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "ADAPT-EDT" }));

// Authentification (login public ; /me protégé dans le routeur).
app.use("/api/auth", authRouter);

// Tout le reste exige un compte connecté.
app.use("/api", requireAuth);

// Référentiel : lecture pour tous, écriture chargé/admin.
const dataGuard = writeGuard("ADMIN", "CHARGE");
app.use("/api/teachers", dataGuard, crudRouter("teacher", { orderBy: { name: "asc" }, include: { availabilities: true } }));
app.use("/api/subjects", dataGuard, crudRouter("subject", { orderBy: { name: "asc" } }));
app.use("/api/rooms", dataGuard, crudRouter("room", { orderBy: { name: "asc" } }));
app.use("/api/classes", dataGuard, crudRouter("klass", { orderBy: { name: "asc" } }));
app.use("/api/timeslots", dataGuard, crudRouter("timeslot", { orderBy: [{ day: "asc" }, { order: "asc" }] }));
app.use("/api/lessons", dataGuard, crudRouter("lesson", { orderBy: { createdAt: "asc" }, include: { klass: true, subject: true, teacher: true } }));

app.use("/api/availability", dataGuard, availabilityRouter);
app.use("/api/calendar", dataGuard, calendarRouter);
app.use("/api/generate", writeGuard("ADMIN", "CHARGE"), generateRouter);
app.use("/api/import", requireRole("ADMIN", "CHARGE"), importRouter);

// Administration.
app.use("/api/users", requireRole("ADMIN"), usersRouter);
app.use("/api/settings", writeGuard("ADMIN"), settingsRouter);

// Modules ouverts aux comptes connectés (filtrage interne par rôle).
app.use("/api/room-requests", roomRequestsRouter);
app.use("/api/program", programRouter);
app.use("/api/search", searchRouter);
app.use("/api/export", exportRouter);
app.use("/api/me", meRouter);

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 4000;
app.listen(PORT, () => console.log(`ADAPT-EDT API en écoute sur http://localhost:${PORT}`));
