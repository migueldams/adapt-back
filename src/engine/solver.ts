import {
  SolverInput, SolverResult, Placement, Unplaced, SolverSlot, SolverRoom, SolverOptions, Relaxation,
} from "./types";

// Une "séance" unitaire = une heure d'un cours à placer.
interface Unit {
  uid: number;
  lessonId: string;
  klassId: string;
  subjectId: string;
  teacherId: string;
}

const TIME_BUDGET_MS = 8_000;
const MAX_EXPANSIONS_PER_ATTEMPT = 200_000;

// Mélange déterministe (Fisher-Yates) — graine fournie pour reproductibilité.
function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function mulberry32(seed: number) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function generate(input: SolverInput): SolverResult {
  const startedAt = Date.now();
  const opts: SolverOptions = input.options ?? {
    enforceMorningForHeavy: true, spreadSubjects: true, compactDays: true,
    maxHoursPerDayPerClass: 0, degradedMode: false, attempts: 4,
  };
  const attempts = Math.max(1, opts.attempts ?? 4);

  // On lance plusieurs tentatives avec un ordre randomisé.
  // En mode dégradé, après une première vague qui échoue, on relâche progressivement
  // certaines contraintes douces (et seulement à ce moment).
  let best: SolverResult | null = null;
  let totalAttempts = 0;

  // Étape 1 : tentatives normales.
  for (let i = 0; i < attempts; i++) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) break;
    totalAttempts++;
    const r = attempt(input, opts, mulberry32(0x1234 + i), startedAt, []);
    if (!best || compareResults(r, best) > 0) best = r;
    if (best.status === "OK") break;
  }

  // Étape 2 : mode dégradé — on relâche par paliers.
  // On utilise "relaxedLessonIds" pour autoriser, pour ces cours-là, des écarts ciblés :
  //  - palier 1 : ignorer la disponibilité de l'enseignant
  //  - palier 2 : ignorer en plus le type de salle (toute salle assez grande)
  //  - palier 3 : ignorer en plus la capacité (toute salle)
  if (opts.degradedMode && best && best.status !== "OK") {
    const stillUnplaced = () => best!.unplaced.map((u) => u.lessonId);
    for (const level of [1, 2, 3] as const) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) break;
      const targets = stillUnplaced();
      if (targets.length === 0) break;
      for (let i = 0; i < Math.min(3, attempts); i++) {
        if (Date.now() - startedAt > TIME_BUDGET_MS) break;
        totalAttempts++;
        const r = attempt(input, opts, mulberry32(0xABCD + level * 100 + i), startedAt, targets.map((id) => ({ lessonId: id, level })));
        if (compareResults(r, best!) > 0) best = r;
        if (best!.status === "OK") break;
      }
      if (best.status === "OK") break;
    }
  }

  best!.stats.attempts = totalAttempts;
  best!.stats.elapsedMs = Date.now() - startedAt;
  return best!;
}

// Compare deux résultats — plus de séances placées d'abord, moins de relaxations ensuite, moins de trous.
function compareResults(a: SolverResult, b: SolverResult): number {
  if (a.stats.placed !== b.stats.placed) return a.stats.placed - b.stats.placed;
  if (a.relaxations.length !== b.relaxations.length) return b.relaxations.length - a.relaxations.length;
  return b.stats.gaps - a.stats.gaps;
}

interface Relax { lessonId: string; level: 1 | 2 | 3; }

function attempt(input: SolverInput, opts: SolverOptions, rng: () => number, startedAt: number, relaxList: Relax[]): SolverResult {
  const { teachers, subjects, rooms, classes, slots, lessons } = input;
  const relaxByLesson = new Map<string, 1 | 2 | 3>();
  for (const r of relaxList) relaxByLesson.set(r.lessonId, r.level);

  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classById = new Map(classes.map((c) => [c.id, c]));
  const slotById = new Map(slots.map((s) => [s.id, s]));

  function roomsForLesson(klassSize: number, requiredType: string | null, lessonId: string): SolverRoom[] {
    const lvl = relaxByLesson.get(lessonId) ?? 0;
    if (lvl >= 4) {
      return rooms;
    }
    return rooms.filter((r) => {
      const cap = lvl >= 3 ? true : r.capacity >= klassSize;
      const typeOk = lvl >= 2 ? true : (!requiredType || r.type === requiredType);
      return cap && typeOk;
    });
  }
  function slotsForTeacher(teacherId: string, lessonId: string): SolverSlot[] {
    const lvl = relaxByLesson.get(lessonId) ?? 0;
    if (lvl >= 4) return slots;
    
    const t = teacherById.get(teacherId)!;
    if (t.availableSlotIds.size === 0) return slots;
    return slots.filter((s) => t.availableSlotIds.has(s.id));
  }

  // Construction des unités.
  const units: Unit[] = [];
  let uid = 0;
  for (const l of lessons) {
    for (let i = 0; i < l.hoursPerWeek; i++)
      units.push({ uid: uid++, lessonId: l.id, klassId: l.klassId, subjectId: l.subjectId, teacherId: l.teacherId });
  }

  // Diagnostic d'infaisabilité (avant recherche).
  const unplaced: Unplaced[] = [];
  const infeasibleLessonIds = new Set<string>();
  for (const l of lessons) {
    const cls = classById.get(l.klassId), subj = subjectById.get(l.subjectId), teacher = teacherById.get(l.teacherId);
    const label = `${cls?.name ?? "?"} · ${subj?.name ?? "?"}`;
    if (!cls || !subj || !teacher) {
      infeasibleLessonIds.add(l.id);
      unplaced.push({ lessonId: l.id, label, reason: "Référence manquante." });
      continue;
    }
    const compatibleRooms = roomsForLesson(cls.size, subj.requiresRoomType, l.id);
    if (compatibleRooms.length === 0) {
      infeasibleLessonIds.add(l.id);
      unplaced.push({
        lessonId: l.id, label,
        reason: subj.requiresRoomType
          ? `Aucune salle de type ${subj.requiresRoomType} avec capacité ≥ ${cls.size}.`
          : `Aucune salle avec capacité ≥ ${cls.size}.`,
      });
      continue;
    }
    const avail = slotsForTeacher(l.teacherId, l.id).length;
    if (avail < l.hoursPerWeek) {
      infeasibleLessonIds.add(l.id);
      unplaced.push({
        lessonId: l.id, label,
        reason: `Disponibilité insuffisante de ${teacher.name} : ${avail} créneau(x) pour ${l.hoursPerWeek}h.`,
      });
    }
  }

  const placeable = units.filter((u) => !infeasibleLessonIds.has(u.lessonId));

  // Heuristique MRV + RANDOMISATION : ordre principal par contrainte, mais on brouille les ex æquo.
  const domainSize = new Map<number, number>();
  for (const u of placeable) {
    const subj = subjectById.get(u.subjectId)!, cls = classById.get(u.klassId)!;
    const nRooms = roomsForLesson(cls.size, subj.requiresRoomType, u.lessonId).length;
    const nSlots = slotsForTeacher(u.teacherId, u.lessonId).length;
    domainSize.set(u.uid, nRooms * nSlots);
  }
  const noise = new Map<number, number>();
  for (const u of placeable) noise.set(u.uid, rng());
  placeable.sort((a, b) => {
    const da = domainSize.get(a.uid)!, db = domainSize.get(b.uid)!;
    if (da !== db) return da - db;
    const ra = subjectById.get(a.subjectId)!.requiresRoomType ? 0 : 1;
    const rb = subjectById.get(b.subjectId)!.requiresRoomType ? 0 : 1;
    if (ra !== rb) return ra - rb;
    return noise.get(a.uid)! - noise.get(b.uid)!;
  });

  // États d'occupation.
  const teacherBusy = new Set<string>(input.fixedTeacherSlots ?? []);
  const classBusy = new Set<string>(input.fixedClassSlots ?? []);
  const roomBusy = new Set<string>(input.fixedRoomSlots ?? []);
  const teacherHours = new Map<string, number>();
  const classSubjectDay = new Map<string, number>();
  const classDayOrders = new Map<string, Set<number>>();
  const classDayCount = new Map<string, number>();

  const result: Placement[] = [];

  let bestPartial: Placement[] = [];

  function saveBest() {
    if (result.length > bestPartial.length) {
      bestPartial = [...result];
    }
  }


  let expansions = 0;
  const k = (a: string, b: string) => a + "|" + b;

  function score(u: Unit, slot: SolverSlot): number {
    const subj = subjectById.get(u.subjectId)!;
    let s = 0;
    if (opts.enforceMorningForHeavy && subj.cognitiveLoad >= 4) s += slot.period === "MATIN" ? 3 : -2;
    if (opts.spreadSubjects) {
      const csd = classSubjectDay.get(`${u.klassId}|${u.subjectId}|${slot.day}`) ?? 0;
      s -= csd * 4;
    }
    if (opts.compactDays) {
      const ords = classDayOrders.get(`${u.klassId}|${slot.day}`);
      if (ords && (ords.has(slot.order - 1) || ords.has(slot.order + 1))) s += 2;
    }
    // Petit bruit aléatoire pour briser les ex æquo.
    return s + (rng() - 0.5) * 0.1;
  }

  function solve(i: number): boolean {
    if (i >= placeable.length) return true;
    if (++expansions > MAX_EXPANSIONS_PER_ATTEMPT) return false;
    if ((expansions & 1023) === 0 && Date.now() - startedAt > TIME_BUDGET_MS) return false;

    const u = placeable[i];
    const subj = subjectById.get(u.subjectId)!;
    const cls = classById.get(u.klassId)!;
    const teacher = teacherById.get(u.teacherId)!;
    const lvl = relaxByLesson.get(u.lessonId) ?? 0;

    const okSlots = slotsForTeacher(u.teacherId, u.lessonId);
    const okRooms = roomsForLesson(cls.size, subj.requiresRoomType, u.lessonId);

    const used = teacherHours.get(u.teacherId) ?? 0;
    // Charge max : ignorée seulement aux paliers de relâchement.
    if (lvl < 1 && used >= teacher.maxHoursPerWeek) return false;

    const cands: {
      slot: SolverSlot;
      room: SolverRoom;
      s: number;
      penalty: number;
    }[] = [];

    for (const slot of okSlots) {

      for (const room of okRooms) {

        let penalty = 0;

        if (teacherBusy.has(k(u.teacherId, slot.id))) {
          penalty += opts.degradedMode ? 50 : 100000;
        }

        if (classBusy.has(k(u.klassId, slot.id))) {
          penalty += opts.degradedMode ? 200 : 100000;
        }

        if (
          opts.maxHoursPerDayPerClass > 0 &&
          (classDayCount.get(`${u.klassId}|${slot.day}`) ?? 0)
          >= opts.maxHoursPerDayPerClass
        ) {
          penalty += opts.degradedMode ? 30 : 100000;
        }

        if (roomBusy.has(k(room.id, slot.id))) {
          penalty += opts.degradedMode ? 40 : 100000;
        }

        cands.push({
          slot,
          room,
          s: score(u, slot),
          penalty,
        });
      }
    }
    if (cands.length === 0) {

      saveBest();

      if (opts.degradedMode) {
        return solve(i + 1);
      }

      return false;
    }

    cands.sort((a, b) => {
      const sa = a.s - a.penalty;
      const sb = b.s - b.penalty;
      return sb - sa;
    });

    for (const c of cands) {
      teacherBusy.add(k(u.teacherId, c.slot.id));
      classBusy.add(k(u.klassId, c.slot.id));
      roomBusy.add(k(c.room.id, c.slot.id));
      teacherHours.set(u.teacherId, used + 1);
      const csdKey = `${u.klassId}|${u.subjectId}|${c.slot.day}`;
      classSubjectDay.set(csdKey, (classSubjectDay.get(csdKey) ?? 0) + 1);
      const cdoKey = `${u.klassId}|${c.slot.day}`;
      let ords = classDayOrders.get(cdoKey);
      if (!ords) { ords = new Set(); classDayOrders.set(cdoKey, ords); }
      ords.add(c.slot.order);
      classDayCount.set(cdoKey, (classDayCount.get(cdoKey) ?? 0) + 1);
      result.push({
        lessonId: u.lessonId, klassId: u.klassId, subjectId: u.subjectId,
        teacherId: u.teacherId, timeslotId: c.slot.id, roomId: c.room.id,
      });

      saveBest();

      if (solve(i + 1)) return true;
      result.pop();
      teacherBusy.delete(k(u.teacherId, c.slot.id));
      classBusy.delete(k(u.klassId, c.slot.id));
      roomBusy.delete(k(c.room.id, c.slot.id));
      teacherHours.set(u.teacherId, used);
      classSubjectDay.set(csdKey, (classSubjectDay.get(csdKey) ?? 1) - 1);
      ords.delete(c.slot.order);
      classDayCount.set(cdoKey, (classDayCount.get(cdoKey) ?? 1) - 1);
    }
    return false;
  }

  let solved = solve(0);

  if (!solved && opts.degradedMode && bestPartial.length > 0) {
    result.length = 0;
    result.push(...bestPartial);
    solved = true;
  }

  if (!solved) {
    const placedByLesson = new Map<string, number>();
    for (const p of result) placedByLesson.set(p.lessonId, (placedByLesson.get(p.lessonId) ?? 0) + 1);
    for (const l of lessons) {
      if (infeasibleLessonIds.has(l.id)) continue;
      const placed = placedByLesson.get(l.id) ?? 0;
      if (placed < l.hoursPerWeek) {
        const cls = classById.get(l.klassId), subj = subjectById.get(l.subjectId);
        unplaced.push({
          lessonId: l.id,
          label: `${cls?.name ?? "?"} · ${subj?.name ?? "?"}`,
          reason: `Placement partiel : ${placed}/${l.hoursPerWeek}h. Contraintes trop serrées.`,
        });
      }
    }
  }

  // Construction de la liste des relaxations effectivement utilisées (cours non infaisable
  // qui a été placé grâce à un palier de relâchement).
  const placedSet = new Set(result.map((p) => p.lessonId));
  const relaxations: Relaxation[] = [];
  for (const r of relaxList) {
    if (!placedSet.has(r.lessonId)) continue;
    const l = lessons.find((x) => x.id === r.lessonId);
    if (!l) continue;
    const cls = classById.get(l.klassId), subj = subjectById.get(l.subjectId), teacher = teacherById.get(l.teacherId);
    const label = `${cls?.name ?? "?"} · ${subj?.name ?? "?"}`;
    if (r.level >= 1) relaxations.push({ lessonId: l.id, label, type: "AVAILABILITY", detail: `Disponibilité de ${teacher?.name ?? "l'enseignant"} ignorée pour permettre le placement.` });
    if (r.level >= 2) relaxations.push({ lessonId: l.id, label, type: "ROOM_TYPE", detail: `Type de salle requis ignoré (${subj?.requiresRoomType ?? "—"}).` });
    if (r.level >= 3) relaxations.push({ lessonId: l.id, label, type: "ROOM_CAPACITY", detail: `Capacité de salle ignorée (effectif ${cls?.size}).` });
  }

  const total = units.length, placed = result.length;
  const gaps = computeGaps(result, slotById);
  const morningRatio = computeMorningRatio(result, subjectById, slotById);
  const status: SolverResult["status"] = unplaced.length === 0 ? "OK" : placed > 0 ? "PARTIEL" : "ECHEC";

  return { status, placements: result, unplaced, relaxations, stats: { placed, total, gaps, morningRatio, attempts: 0, elapsedMs: 0 } };
}

function computeGaps(placements: Placement[], slotById: Map<string, SolverSlot>): number {
  const byClassDay = new Map<string, number[]>();
  for (const p of placements) {
    const s = slotById.get(p.timeslotId)!;
    const k = `${p.klassId}|${s.day}`;
    const arr = byClassDay.get(k) ?? [];
    arr.push(s.order);
    byClassDay.set(k, arr);
  }
  let gaps = 0;
  for (const orders of byClassDay.values()) {
    orders.sort((a, b) => a - b);
    const span = orders[orders.length - 1] - orders[0] + 1;
    gaps += span - orders.length;
  }
  return gaps;
}

function computeMorningRatio(
  placements: Placement[],
  subjectById: Map<string, { cognitiveLoad: number }>,
  slotById: Map<string, SolverSlot>
): number {
  let heavy = 0, heavyMorning = 0;
  for (const p of placements) {
    const subj = subjectById.get(p.subjectId);
    if (subj && subj.cognitiveLoad >= 4) {
      heavy++;
      if (slotById.get(p.timeslotId)!.period === "MATIN") heavyMorning++;
    }
  }
  return heavy === 0 ? 1 : Math.round((heavyMorning / heavy) * 100) / 100;
}
