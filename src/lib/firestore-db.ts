import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { getFirebaseFirestore } from "@/lib/firebase/client";
import { MAX_FIRESTORE_IMAGE_LENGTH } from "@/lib/image-data";
import type {
  RoutineExercise,
  SessionExercise,
  WorkoutRoutine,
  WorkoutSession,
} from "@/lib/workout-types";

type ImageOwner = "routine" | "session";
export type WorkoutRoutineSummary = Pick<
  WorkoutRoutine,
  "id" | "name" | "dayOfWeek"
>;
type StoredExercise = {
  image?: string;
};

const IMAGE_COLLECTION = "images";
const ROUTINE_COLLECTION = "routines";
const SESSION_COLLECTION = "sessions";
const MAX_FIRESTORE_DOCUMENT_BYTES = 900_000;
const sessionImageReferences = new Map<string, Set<string>>();

function sessionCacheKey(uid: string, sessionId: string) {
  return `${uid}/${sessionId}`;
}

function userCollection(uid: string, name: string) {
  return collection(getFirebaseFirestore(), "users", uid, name);
}

function userDocument(uid: string, name: string, id: string) {
  return doc(getFirebaseFirestore(), "users", uid, name, id);
}

function imageDocumentId(
  owner: ImageOwner,
  ownerId: string,
  exerciseId: string,
) {
  return `${owner}_${ownerId}_${exerciseId}`;
}

function storedImageReferences(exercises: StoredExercise[] | undefined) {
  return (exercises ?? [])
    .map((exercise) => exercise.image)
    .filter((image): image is string => typeof image === "string");
}

function withoutUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => withoutUndefined(item)) as T;
  }
  if (typeof value !== "object" || value === null) return value;

  const entries = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .map(([key, item]) => [key, withoutUndefined(item)]);
  return Object.fromEntries(entries) as T;
}

function routineFromSnapshot(
  snapshot: QueryDocumentSnapshot<DocumentData>,
): WorkoutRoutine {
  return { ...snapshot.data(), id: snapshot.id } as WorkoutRoutine;
}

function sessionFromSnapshot(
  snapshot: QueryDocumentSnapshot<DocumentData>,
): WorkoutSession {
  return { ...snapshot.data(), id: snapshot.id } as WorkoutSession;
}

async function hydrateImages<T extends { exercises: StoredExercise[] }>(
  uid: string,
  owner: ImageOwner,
  ownerId: string,
  item: T,
): Promise<T> {
  const exercises = await Promise.all(
    item.exercises.map(async (exercise) => {
      if (!exercise.image) return exercise;

      const snapshot = await getDoc(
        doc(getFirebaseFirestore(), "users", uid, IMAGE_COLLECTION, exercise.image),
      );
      if (!snapshot.exists()) {
        throw new Error(
          `No se encontró la imagen asociada al ${owner === "routine" ? "ejercicio de la rutina" : "ejercicio de la sesión"}.`,
        );
      }

      const data = snapshot.data().data;
      if (typeof data !== "string") {
        throw new Error("Firestore contiene una imagen con formato inválido.");
      }
      return { ...exercise, image: data };
    }),
  );
  return { ...item, id: ownerId, exercises } as T;
}

function serializeRoutine(routine: WorkoutRoutine) {
  const images: Array<{ id: string; data: string; exerciseId: string }> = [];
  const exercises = routine.exercises.map((exercise: RoutineExercise) => {
    if (!exercise.image) return exercise;
    assertImageSize(exercise.image);
    const imageId = imageDocumentId("routine", routine.id, exercise.id);
    images.push({ id: imageId, data: exercise.image, exerciseId: exercise.id });
    return { ...exercise, image: imageId };
  });
  return { document: { ...routine, exercises }, images };
}

function serializeSession(session: WorkoutSession) {
  const images: Array<{ id: string; data: string; exerciseId: string }> = [];
  const exercises = session.exercises.map((exercise: SessionExercise) => {
    if (!exercise.image) return exercise;
    assertImageSize(exercise.image);
    const imageId = imageDocumentId(
      "session",
      session.id,
      exercise.routineExerciseId,
    );
    images.push({
      id: imageId,
      data: exercise.image,
      exerciseId: exercise.routineExerciseId,
    });
    return { ...exercise, image: imageId };
  });
  return { document: { ...session, exercises }, images };
}

function assertImageSize(image: string) {
  if (
    image.length > MAX_FIRESTORE_IMAGE_LENGTH ||
    !/^data:image\/(?:jpeg|png|webp|gif);base64,/.test(image)
  ) {
    throw new Error(
      "La imagen no es válida o supera el tamaño máximo admitido por Firestore.",
    );
  }
}

function assertDocumentSize(value: unknown) {
  const document = JSON.stringify(value);
  if (new TextEncoder().encode(document).byteLength > MAX_FIRESTORE_DOCUMENT_BYTES) {
    throw new Error(
      "Este registro supera el tamaño máximo seguro de Firestore. Reduce la cantidad de series o ejercicios.",
    );
  }
}

async function writeImageDocuments(
  uid: string,
  owner: ImageOwner,
  ownerId: string,
  images: Array<{ id: string; data: string; exerciseId: string }>,
  existingIds: Set<string> = new Set(),
) {
  const pending = images.filter((image) => !existingIds.has(image.id));
  if (pending.length > 499) {
    throw new Error(
      "Hay demasiadas imágenes en este registro para guardarlas en una sola operación.",
    );
  }

  if (pending.length === 0) return;
  const batch = writeBatch(getFirebaseFirestore());
  for (const image of pending) {
    batch.set(
      doc(getFirebaseFirestore(), "users", uid, IMAGE_COLLECTION, image.id),
      {
        data: image.data,
        owner,
        ownerId,
        exerciseId: image.exerciseId,
      },
    );
  }
  await batch.commit();
}

async function deleteImageDocuments(uid: string, ids: string[]) {
  for (let offset = 0; offset < ids.length; offset += 450) {
    const batch = writeBatch(getFirebaseFirestore());
    ids.slice(offset, offset + 450).forEach((id) => {
      batch.delete(
        doc(getFirebaseFirestore(), "users", uid, IMAGE_COLLECTION, id),
      );
    });
    await batch.commit();
  }
}

export async function getRoutines(
  uid: string,
  includeAssigned = false,
): Promise<WorkoutRoutine[]> {
  const [routineSnapshot, assignedSnapshot] = await Promise.all([
    getDocs(
      query(userCollection(uid, ROUTINE_COLLECTION), orderBy("dayOfWeek")),
    ),
    includeAssigned
      ? getDocs(
          collection(getFirebaseFirestore(), "users", uid, "assignedRoutines"),
        )
      : Promise.resolve(undefined),
  ]);
  const routines = routineSnapshot.docs.map(routineFromSnapshot);
  const assignedRoutines =
    assignedSnapshot?.docs.map((snapshot) =>
      routineFromSnapshot(snapshot as QueryDocumentSnapshot<DocumentData>),
    ) ?? [];
  const allRoutines = [...routines, ...assignedRoutines];
  const hydrated = await Promise.all(
    allRoutines.map((routine) =>
      hydrateImages(uid, "routine", routine.id, routine),
    ),
  );
  return hydrated.sort(
    (left, right) =>
      left.dayOfWeek - right.dayOfWeek ||
      left.name.localeCompare(right.name),
  );
}

export async function getRoutineSummaries(
  uid: string,
): Promise<WorkoutRoutineSummary[]> {
  const snapshot = await getDocs(
    query(userCollection(uid, ROUTINE_COLLECTION), orderBy("dayOfWeek")),
  );
  return snapshot.docs.map((routineSnapshot) => {
    const data = routineSnapshot.data();
    if (typeof data.name !== "string" || typeof data.dayOfWeek !== "number") {
      throw new Error("Firestore contiene una rutina con formato inválido.");
    }
    return {
      id: routineSnapshot.id,
      name: data.name,
      dayOfWeek: data.dayOfWeek,
    };
  });
}

export async function saveRoutine(
  uid: string,
  routine: WorkoutRoutine,
): Promise<void> {
  const routineRef = userDocument(uid, ROUTINE_COLLECTION, routine.id);
  const existing = await getDoc(routineRef);
  const oldImageIds = existing.exists()
    ? storedImageReferences(
        (existing.data().exercises as StoredExercise[] | undefined) ?? [],
      )
    : [];
  const { document, images } = serializeRoutine(routine);
  assertDocumentSize(document);
  const nextImageIds = new Set(images.map((image) => image.id));

  await writeImageDocuments(uid, "routine", routine.id, images);
  await writeRoutineDocument(uid, document);
  await deleteImageDocuments(
    uid,
    oldImageIds.filter((imageId) => !nextImageIds.has(imageId)),
  );
}

async function writeRoutineDocument(
  uid: string,
  routine: WorkoutRoutine,
) {
  const batch = writeBatch(getFirebaseFirestore());
  batch.set(
    userDocument(uid, ROUTINE_COLLECTION, routine.id),
    withoutUndefined(routine),
  );
  await batch.commit();
}

export async function deleteRoutine(uid: string, id: string): Promise<void> {
  const routineRef = userDocument(uid, ROUTINE_COLLECTION, id);
  const existing = await getDoc(routineRef);
  const imageIds = existing.exists()
    ? storedImageReferences(
        (existing.data().exercises as StoredExercise[] | undefined) ?? [],
      )
    : [];
  await deleteDoc(routineRef);
  await deleteImageDocuments(uid, imageIds);
}

export async function getSavedSessions(
  uid: string,
): Promise<WorkoutSession[]> {
  const snapshot = await getDocs(
    query(userCollection(uid, SESSION_COLLECTION), orderBy("startedAt", "desc")),
  );
  return snapshot.docs
    .map(sessionFromSnapshot)
    .filter((session) => session.status !== "active")
    .map((session) => {
      const exercises = session.exercises.map((exercise) => {
        const savedExercise = { ...exercise };
        delete savedExercise.image;
        return savedExercise;
      });
      return { ...session, exercises };
    });
}

export async function getActiveSession(
  uid: string,
): Promise<WorkoutSession | undefined> {
  const snapshot = await getDocs(
    query(
      userCollection(uid, SESSION_COLLECTION),
      where("status", "==", "active"),
      limit(1),
    ),
  );
  const sessionSnapshot = snapshot.docs[0];
  if (!sessionSnapshot) return undefined;

  const session = sessionFromSnapshot(sessionSnapshot);
  const imageIds = new Set(
    storedImageReferences(
      session.exercises as StoredExercise[],
    ),
  );
  sessionImageReferences.set(sessionCacheKey(uid, session.id), imageIds);
  return hydrateImages(uid, "session", session.id, session);
}

export async function saveSession(
  uid: string,
  session: WorkoutSession,
): Promise<void> {
  const sessionRef = userDocument(uid, SESSION_COLLECTION, session.id);
  const cacheKey = sessionCacheKey(uid, session.id);
  let oldImageIds = sessionImageReferences.get(cacheKey);
  if (!oldImageIds) {
    const existing = await getDoc(sessionRef);
    oldImageIds = existing.exists()
      ? new Set(
          storedImageReferences(
            (existing.data().exercises as StoredExercise[] | undefined) ?? [],
          ),
        )
      : new Set<string>();
  }
  const { document, images } = serializeSession(session);
  assertDocumentSize(document);
  await writeImageDocuments(uid, "session", session.id, images, oldImageIds);

  const batch = writeBatch(getFirebaseFirestore());
  batch.set(sessionRef, withoutUndefined(document));
  await batch.commit();
  const nextImageIds = new Set(images.map((image) => image.id));
  sessionImageReferences.set(cacheKey, nextImageIds);
  await deleteImageDocuments(
    uid,
    [...oldImageIds].filter((imageId) => !nextImageIds.has(imageId)),
  );
}

export async function deleteSession(uid: string, id: string): Promise<void> {
  const sessionRef = userDocument(uid, SESSION_COLLECTION, id);
  const existing = await getDoc(sessionRef);
  const imageIds = existing.exists()
    ? storedImageReferences(
        (existing.data().exercises as StoredExercise[] | undefined) ?? [],
      )
    : [];
  await deleteDoc(sessionRef);
  await deleteImageDocuments(uid, imageIds);
  sessionImageReferences.delete(sessionCacheKey(uid, id));
}

export async function exportUserData(uid: string): Promise<Blob> {
  const [routines, sessionSnapshot] = await Promise.all([
    getRoutines(uid),
    getDocs(
      query(userCollection(uid, SESSION_COLLECTION), orderBy("startedAt", "desc")),
    ),
  ]);
  const sessions = await Promise.all(
    sessionSnapshot.docs.map((snapshot) => {
      const session = sessionFromSnapshot(snapshot);
      return hydrateImages(uid, "session", session.id, session);
    }),
  );
  const contents = JSON.stringify({
    format: "forma-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    routines,
    sessions,
  });
  return new Blob([contents], { type: "application/json" });
}

export async function importUserData(uid: string, file: Blob): Promise<void> {
  const restored: unknown = JSON.parse(await file.text());
  if (
    !isRecord(restored) ||
    restored.format !== "forma-backup" ||
    restored.version !== 1 ||
    !Array.isArray(restored.routines) ||
    !Array.isArray(restored.sessions) ||
    !restored.routines.every(isWorkoutRoutine) ||
    !restored.sessions.every(isWorkoutSession) ||
    restored.sessions.filter(
      (session) => isRecord(session) && session.status === "active",
    ).length > 1
  ) {
    throw new Error("El archivo no es un respaldo de Forma válido.");
  }

  await clearUserData(uid);
  for (const routine of restored.routines) {
    await saveRoutine(uid, routine);
  }
  for (const session of restored.sessions) {
    await saveSession(uid, session);
  }
}

async function clearUserData(uid: string) {
  for (const collectionName of [
    ROUTINE_COLLECTION,
    SESSION_COLLECTION,
    IMAGE_COLLECTION,
  ]) {
    const snapshot = await getDocs(userCollection(uid, collectionName));
    for (let offset = 0; offset < snapshot.docs.length; offset += 450) {
      const batch = writeBatch(getFirebaseFirestore());
      snapshot.docs.slice(offset, offset + 450).forEach((item) => {
        batch.delete(item.ref);
      });
      await batch.commit();
    }
    for (const key of sessionImageReferences.keys()) {
      if (key.startsWith(`${uid}/`)) sessionImageReferences.delete(key);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isImageData(value: unknown): value is string | undefined {
  return (
    value === undefined ||
    (typeof value === "string" &&
      value.length <= MAX_FIRESTORE_IMAGE_LENGTH &&
      /^data:image\/(?:jpeg|png|webp|gif);base64,/.test(value))
  );
}

function isWorkoutRoutine(value: unknown): value is WorkoutRoutine {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    isFiniteNumber(value.updatedAt) &&
    typeof value.dayOfWeek === "number" &&
    Number.isInteger(value.dayOfWeek) &&
    value.dayOfWeek >= 0 &&
    value.dayOfWeek <= 6 &&
    Array.isArray(value.exercises) &&
    value.exercises.every(
      (exercise) =>
        isRecord(exercise) &&
        typeof exercise.id === "string" &&
        typeof exercise.name === "string" &&
        isImageData(exercise.image) &&
        isFiniteNumber(exercise.restBetweenSetsSeconds) &&
        isFiniteNumber(exercise.restAfterExerciseSeconds) &&
        Array.isArray(exercise.sets) &&
        exercise.sets.every(
          (set) =>
            isRecord(set) &&
            typeof set.id === "string" &&
            isFiniteNumber(set.repetitions) &&
            isFiniteNumber(set.loadKg),
        ),
    )
  );
}

function isWorkoutSession(value: unknown): value is WorkoutSession {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.routineId === "string" &&
    typeof value.routineName === "string" &&
    isFiniteNumber(value.startedAt) &&
    (value.finishedAt === undefined || isFiniteNumber(value.finishedAt)) &&
    (value.restEndsAt === undefined || isFiniteNumber(value.restEndsAt)) &&
    (value.status === "active" ||
      value.status === "completed" ||
      value.status === "incomplete") &&
    isFiniteNumber(value.currentExerciseIndex) &&
    Number.isInteger(value.currentExerciseIndex) &&
    isFiniteNumber(value.currentSetIndex) &&
    Number.isInteger(value.currentSetIndex) &&
    Array.isArray(value.exercises) &&
    value.exercises.every(
      (exercise) =>
        isRecord(exercise) &&
        typeof exercise.routineExerciseId === "string" &&
        typeof exercise.name === "string" &&
        isImageData(exercise.image) &&
        isFiniteNumber(exercise.restBetweenSetsSeconds) &&
        isFiniteNumber(exercise.restAfterExerciseSeconds) &&
        Array.isArray(exercise.sets) &&
        exercise.sets.every(
          (set) =>
            isRecord(set) &&
            typeof set.id === "string" &&
            isFiniteNumber(set.targetRepetitions) &&
            isFiniteNumber(set.targetLoadKg) &&
            isFiniteNumber(set.repetitions) &&
            isFiniteNumber(set.loadKg) &&
            typeof set.completed === "boolean",
        ),
    )
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
