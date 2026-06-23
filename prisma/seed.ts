import { prisma } from "../src/lib/prisma";
import bcrypt from "bcryptjs";
const hash = (pw: string) => bcrypt.hashSync(pw, 10);

// Jeu de données d'exemple : un lycée camerounais, prêt à générer dès l'installation.
async function main() {
  console.log("Nettoyage…");
  await prisma.scheduledSession.deleteMany();
  await prisma.generationRun.deleteMany();
  await prisma.programItem.deleteMany();
  await prisma.roomRequest.deleteMany();
  await prisma.calendarEvent.deleteMany();
  await prisma.availability.deleteMany();
  await prisma.lesson.deleteMany();
  await prisma.timeslot.deleteMany();
  await prisma.user.deleteMany();
  await prisma.teacher.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.room.deleteMany();
  await prisma.klass.deleteMany();
  await prisma.settings.deleteMany();

  console.log("Grille horaire (lun–ven, 6 créneaux/jour)…");
  const times = [
    { order: 1, startTime: "07:30", endTime: "08:30", period: "MATIN" as const },
    { order: 2, startTime: "08:30", endTime: "09:30", period: "MATIN" as const },
    { order: 3, startTime: "09:45", endTime: "10:45", period: "MATIN" as const },
    { order: 4, startTime: "10:45", endTime: "11:45", period: "MATIN" as const },
    { order: 5, startTime: "13:00", endTime: "14:00", period: "APRESMIDI" as const },
    { order: 6, startTime: "14:00", endTime: "15:00", period: "APRESMIDI" as const },
  ];
  const slotId = new Map<string, string>(); // `${day}-${order}` -> id
  for (let day = 1; day <= 5; day++) {
    for (const t of times) {
      const s = await prisma.timeslot.create({ data: { day, ...t } });
      slotId.set(`${day}-${t.order}`, s.id);
    }
  }

  console.log("Matières…");
  const subj = {
    maths: await prisma.subject.create({ data: { name: "Mathématiques", code: "MATH", color: "#E8927C", cognitiveLoad: 5 } }),
    pct: await prisma.subject.create({ data: { name: "Physique-Chimie", code: "PCT", color: "#7FB3D5", cognitiveLoad: 5 } }),
    fr: await prisma.subject.create({ data: { name: "Français", code: "FR", color: "#82C09A", cognitiveLoad: 4 } }),
    en: await prisma.subject.create({ data: { name: "Anglais", code: "EN", color: "#6FC3C3", cognitiveLoad: 3 } }),
    svt: await prisma.subject.create({ data: { name: "SVT", code: "SVT", color: "#A3B86C", cognitiveLoad: 4 } }),
    hg: await prisma.subject.create({ data: { name: "Histoire-Géo", code: "HG", color: "#E6B566", cognitiveLoad: 3 } }),
    info: await prisma.subject.create({ data: { name: "Informatique", code: "INFO", color: "#B79CED", cognitiveLoad: 3, requiresRoomType: "INFO" } }),
    eps: await prisma.subject.create({ data: { name: "EPS", code: "EPS", color: "#F0A868", cognitiveLoad: 2 } }),
    philo: await prisma.subject.create({ data: { name: "Philosophie", code: "PHILO", color: "#9AA7B0", cognitiveLoad: 4 } }),
  };

  console.log("Salles…");
  await prisma.room.createMany({
    data: [
      { name: "Salle 1", capacity: 50, type: "ORDINAIRE" },
      { name: "Salle 2", capacity: 50, type: "ORDINAIRE" },
      { name: "Salle 3", capacity: 50, type: "ORDINAIRE" },
      { name: "Salle 4", capacity: 50, type: "ORDINAIRE" },
      { name: "Laboratoire Sciences", capacity: 50, type: "LABO" },
      { name: "Salle Informatique", capacity: 50, type: "INFO" },
    ],
  });

  console.log("Classes…");
  const k = {
    sixA: await prisma.klass.create({ data: { name: "6e A", level: "6e", size: 45 } }),
    troisA: await prisma.klass.create({ data: { name: "3e A", level: "3e", size: 50 } }),
    premC: await prisma.klass.create({ data: { name: "1ère C", level: "1ère", size: 40 } }),
    tleD: await prisma.klass.create({ data: { name: "Tle D", level: "Tle", size: 38 } }),
  };

  console.log("Enseignants…");
  const t = {
    abena: await prisma.teacher.create({ data: { name: "M. Abena", type: "PERMANENT", maxHoursPerWeek: 24 } }),
    ngono: await prisma.teacher.create({ data: { name: "Mme Ngono", type: "PERMANENT", maxHoursPerWeek: 24 } }),
    eyenga: await prisma.teacher.create({ data: { name: "M. Eyenga", type: "PERMANENT", maxHoursPerWeek: 22 } }),
    mballa: await prisma.teacher.create({ data: { name: "M. Mballa", type: "PERMANENT", maxHoursPerWeek: 22 } }),
    atangana: await prisma.teacher.create({ data: { name: "Mme Atangana", type: "PERMANENT", maxHoursPerWeek: 20 } }),
    fotso: await prisma.teacher.create({ data: { name: "M. Fotso", type: "PERMANENT", maxHoursPerWeek: 20 } }),
    tchami: await prisma.teacher.create({ data: { name: "M. Tchami", type: "PERMANENT", maxHoursPerWeek: 16 } }),
    kouam: await prisma.teacher.create({ data: { name: "M. Kouam", type: "VACATAIRE", maxHoursPerWeek: 12, otherSchools: "Collège Bilingue, Lycée Technique" } }),
    njoya: await prisma.teacher.create({ data: { name: "M. Njoya", type: "VACATAIRE", maxHoursPerWeek: 10, otherSchools: "Université de Yaoundé I" } }),
  };

  console.log("Disponibilités des vacataires…");
  // M. Kouam (Informatique) : mardi, jeudi, vendredi matin.
  const kouamSlots: string[] = [];
  for (const day of [2, 4, 5]) for (const order of [1, 2, 3, 4]) kouamSlots.push(slotId.get(`${day}-${order}`)!);
  await prisma.availability.createMany({ data: kouamSlots.map((s) => ({ teacherId: t.kouam.id, timeslotId: s })) });
  // M. Njoya (Philosophie) : lundi, mercredi matin.
  const njoyaSlots: string[] = [];
  for (const day of [1, 3]) for (const order of [1, 2, 3, 4]) njoyaSlots.push(slotId.get(`${day}-${order}`)!);
  await prisma.availability.createMany({ data: njoyaSlots.map((s) => ({ teacherId: t.njoya.id, timeslotId: s })) });

  console.log("Cours (exigences hebdomadaires)…");
  const L = (klassId: string, subjectId: string, teacherId: string, hoursPerWeek: number) =>
    prisma.lesson.create({ data: { klassId, subjectId, teacherId, hoursPerWeek } });

  // 6e A
  await L(k.sixA.id, subj.maths.id, t.abena.id, 4);
  await L(k.sixA.id, subj.fr.id, t.ngono.id, 5);
  await L(k.sixA.id, subj.en.id, t.eyenga.id, 3);
  await L(k.sixA.id, subj.svt.id, t.atangana.id, 2);
  await L(k.sixA.id, subj.hg.id, t.fotso.id, 3);
  await L(k.sixA.id, subj.eps.id, t.tchami.id, 2);
  await L(k.sixA.id, subj.info.id, t.kouam.id, 2);

  // 3e A
  await L(k.troisA.id, subj.maths.id, t.abena.id, 4);
  await L(k.troisA.id, subj.fr.id, t.ngono.id, 4);
  await L(k.troisA.id, subj.en.id, t.eyenga.id, 3);
  await L(k.troisA.id, subj.pct.id, t.mballa.id, 3);
  await L(k.troisA.id, subj.svt.id, t.atangana.id, 2);
  await L(k.troisA.id, subj.hg.id, t.fotso.id, 3);
  await L(k.troisA.id, subj.eps.id, t.tchami.id, 2);
  await L(k.troisA.id, subj.info.id, t.kouam.id, 2);

  // 1ère C
  const lPremMaths = await L(k.premC.id, subj.maths.id, t.abena.id, 5);
  await L(k.premC.id, subj.pct.id, t.mballa.id, 4);
  await L(k.premC.id, subj.fr.id, t.ngono.id, 3);
  await L(k.premC.id, subj.en.id, t.eyenga.id, 2);
  await L(k.premC.id, subj.svt.id, t.atangana.id, 3);
  await L(k.premC.id, subj.hg.id, t.fotso.id, 2);
  await L(k.premC.id, subj.info.id, t.kouam.id, 2);

  // Tle D
  await L(k.tleD.id, subj.maths.id, t.abena.id, 5);
  const lTlePct = await L(k.tleD.id, subj.pct.id, t.mballa.id, 5);
  await L(k.tleD.id, subj.svt.id, t.atangana.id, 4);
  await L(k.tleD.id, subj.philo.id, t.njoya.id, 4);
  await L(k.tleD.id, subj.en.id, t.eyenga.id, 2);
  await L(k.tleD.id, subj.hg.id, t.fotso.id, 2);

  console.log("Réglages du moteur…");
  await prisma.settings.create({ data: { id: 1 } });

  console.log("Comptes utilisateurs…");
  await prisma.user.create({ data: { name: "Administrateur", email: "admin@ecole.cm", passwordHash: hash("admin123"), role: "ADMIN" } });
  await prisma.user.create({ data: { name: "Chargé académique", email: "charge@ecole.cm", passwordHash: hash("charge123"), role: "CHARGE" } });
  await prisma.user.create({ data: { name: "M. Abena", email: "abena@ecole.cm", passwordHash: hash("prof123"), role: "ENSEIGNANT", teacherId: t.abena.id } });
  await prisma.user.create({ data: { name: "M. Mballa", email: "mballa@ecole.cm", passwordHash: hash("prof123"), role: "ENSEIGNANT", teacherId: t.mballa.id } });

  console.log("Calendrier académique (exemple)…");
  const Y = new Date().getFullYear();
  await prisma.calendarEvent.createMany({
    data: [
      { type: "TRIMESTRE", label: "Premier trimestre", startDate: new Date(`${Y}-09-02`), endDate: new Date(`${Y}-12-13`) },
      { type: "TRIMESTRE", label: "Deuxième trimestre", startDate: new Date(`${Y + 1}-01-06`), endDate: new Date(`${Y + 1}-03-28`) },
      { type: "TRIMESTRE", label: "Troisième trimestre", startDate: new Date(`${Y + 1}-04-07`), endDate: new Date(`${Y + 1}-06-13`) },
      { type: "FERIE", label: "Fête de la Jeunesse", startDate: new Date(`${Y + 1}-02-11`) },
      { type: "FERIE", label: "Fête du Travail", startDate: new Date(`${Y + 1}-05-01`) },
      { type: "FERIE", label: "Fête Nationale", startDate: new Date(`${Y + 1}-05-20`) },
      { type: "EXAMEN", label: "Compositions du 1er trimestre", startDate: new Date(`${Y}-12-02`), endDate: new Date(`${Y}-12-06`) },
    ],
  });

  console.log("Cahier de texte (exemple de progression)…");
  // 1ère C — Mathématiques : programme avancé (avance normale).
  const mathsProg = ["Logique et raisonnement", "Suites numériques", "Limites et continuité", "Dérivation", "Fonctions exponentielles", "Statistiques"];
  for (let i = 0; i < mathsProg.length; i++)
    await prisma.programItem.create({ data: { lessonId: lPremMaths.id, order: i + 1, title: mathsProg[i], done: i < 3, doneDate: i < 3 ? new Date() : null } });
  // Tle D — Physique-Chimie : en retard (peu coché) pour illustrer le signal.
  const pctProg = ["Cinématique", "Lois de Newton", "Énergie mécanique", "Champ électrique", "Oxydoréduction", "Cinétique chimique"];
  for (let i = 0; i < pctProg.length; i++)
    await prisma.programItem.create({ data: { lessonId: lTlePct.id, order: i + 1, title: pctProg[i], done: i < 1, doneDate: i < 1 ? new Date() : null } });

  console.log("Seed terminé. Vous pouvez lancer une génération.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
