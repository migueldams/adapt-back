// Types internes du moteur (indépendants de Prisma pour rester testables).

export type RoomType = "ORDINAIRE" | "LABO" | "INFO" | "AMPHI";
export type Period = "MATIN" | "APRESMIDI";

export interface SolverTeacher {
  id: string;
  name: string;
  maxHoursPerWeek: number;
  availableSlotIds: Set<string>; // vide => disponible partout
}

export interface SolverSubject {
  id: string;
  name: string;
  cognitiveLoad: number;
  requiresRoomType: RoomType | null;
}

export interface SolverRoom {
  id: string;
  name: string;
  capacity: number;
  type: RoomType;
}

export interface SolverClass {
  id: string;
  name: string;
  size: number;
}

export interface SolverSlot {
  id: string;
  day: number;
  order: number;
  period: Period;
}

export interface SolverLesson {
  id: string;
  klassId: string;
  subjectId: string;
  teacherId: string;
  hoursPerWeek: number;
}

export interface SolverOptions {
  enforceMorningForHeavy: boolean;
  spreadSubjects: boolean;
  compactDays: boolean;
  maxHoursPerDayPerClass: number; // 0 = illimité
  // Mode dégradé : autorise le moteur à relâcher des contraintes pour qu'un EDT soit produit
  // même sur des cas sur-contraints. Les relaxations sont retournées dans le rapport.
  degradedMode: boolean;
  // Nombre de tentatives avec ordre randomisé (random restart). 1 = comportement déterministe.
  attempts: number;
}

export interface Relaxation {
  lessonId: string;
  label: string;
  type: "AVAILABILITY" | "ROOM_TYPE" | "ROOM_CAPACITY" | "TEACHER_MAX_HOURS";
  detail: string;
}

export interface SolverInput {
  teachers: SolverTeacher[];
  subjects: SolverSubject[];
  rooms: SolverRoom[];
  classes: SolverClass[];
  slots: SolverSlot[];
  lessons: SolverLesson[];
  options?: SolverOptions;
  // Occupations imposées (ex. demandes de salle approuvées) : `${id}|${slotId}`.
  fixedRoomSlots?: string[];
  fixedTeacherSlots?: string[];
  fixedClassSlots?: string[];
}

export interface Placement {
  lessonId: string;
  klassId: string;
  subjectId: string;
  teacherId: string;
  timeslotId: string;
  roomId: string;
}

export interface Unplaced {
  lessonId: string;
  label: string;
  reason: string;
}

export interface SolverResult {
  status: "OK" | "PARTIEL" | "ECHEC";
  placements: Placement[];
  unplaced: Unplaced[];
  relaxations: Relaxation[];
  stats: { placed: number; total: number; gaps: number; morningRatio: number; attempts: number; elapsedMs: number };
}
