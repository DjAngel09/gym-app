import type { WorkoutRoutine, WorkoutSession } from "./workout-types";

const DATABASE_NAME = "forma-workouts";
const DATABASE_VERSION = 1;
const ROUTINES_STORE = "routines";
const SESSIONS_STORE = "sessions";

let databasePromise: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new Error("Este navegador no permite guardar datos localmente."),
    );
  }

  if (databasePromise) {
    return databasePromise;
  }

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(ROUTINES_STORE)) {
        database.createObjectStore(ROUTINES_STORE, { keyPath: "id" });
      }

      if (!database.objectStoreNames.contains(SESSIONS_STORE)) {
        const sessions = database.createObjectStore(SESSIONS_STORE, {
          keyPath: "id",
        });
        sessions.createIndex("status", "status");
        sessions.createIndex("startedAt", "startedAt");
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };

    request.onerror = () => {
      databasePromise = undefined;
      reject(request.error ?? new Error("No se pudo abrir la base local."));
    };

    request.onblocked = () => {
      databasePromise = undefined;
      reject(
        new Error(
          "Cierra las otras pestañas de la app para actualizar el almacenamiento local.",
        ),
      );
    };
  });

  return databasePromise;
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => {
      reject(transaction.error ?? new Error("Falló una operación local."));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("Se canceló una operación local."));
    };
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      reject(request.error ?? new Error("No se pudieron leer los datos."));
    };
  });
}

export async function getRoutines(): Promise<WorkoutRoutine[]> {
  const database = await openDatabase();
  const transaction = database.transaction(ROUTINES_STORE, "readonly");
  const completion = transactionComplete(transaction);
  const request = transaction.objectStore(ROUTINES_STORE).getAll();
  const [routines] = await Promise.all([requestResult(request), completion]);
  return routines as WorkoutRoutine[];
}

export async function saveRoutine(routine: WorkoutRoutine): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(ROUTINES_STORE, "readwrite");
  const completion = transactionComplete(transaction);
  transaction.objectStore(ROUTINES_STORE).put(routine);
  await completion;
}

export async function deleteRoutine(id: string): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(ROUTINES_STORE, "readwrite");
  const completion = transactionComplete(transaction);
  transaction.objectStore(ROUTINES_STORE).delete(id);
  await completion;
}

export async function getSavedSessions(): Promise<WorkoutSession[]> {
  const database = await openDatabase();
  const transaction = database.transaction(SESSIONS_STORE, "readonly");
  const completion = transactionComplete(transaction);
  const request = transaction.objectStore(SESSIONS_STORE).getAll();
  const [sessions] = await Promise.all([requestResult(request), completion]);
  return (sessions as WorkoutSession[])
    .filter((session) => session.status !== "active")
    .sort((left, right) => right.startedAt - left.startedAt);
}

export async function getActiveSession(): Promise<WorkoutSession | undefined> {
  const database = await openDatabase();
  const transaction = database.transaction(SESSIONS_STORE, "readonly");
  const completion = transactionComplete(transaction);
  const request = transaction
    .objectStore(SESSIONS_STORE)
    .index("status")
    .get("active");
  const [session] = await Promise.all([
    requestResult(request),
    completion,
  ]);
  return session as WorkoutSession | undefined;
}

export async function saveSession(session: WorkoutSession): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(SESSIONS_STORE, "readwrite");
  const completion = transactionComplete(transaction);
  transaction.objectStore(SESSIONS_STORE).put(session);
  await completion;
}

export async function deleteSession(id: string): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(SESSIONS_STORE, "readwrite");
  const completion = transactionComplete(transaction);
  transaction.objectStore(SESSIONS_STORE).delete(id);
  await completion;
}

export async function exportLocalData(): Promise<Blob> {
  const [routines, sessions] = await Promise.all([
    getRoutines(),
    getAllSessions(),
  ]);
  const contents = JSON.stringify(
    await serializeValue({
      format: "forma-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      routines,
      sessions,
    }),
  );

  return new Blob([contents], { type: "application/json" });
}

export async function importLocalData(file: Blob): Promise<void> {
  const parsed: unknown = JSON.parse(await file.text());
  const restored = await deserializeValue(parsed);

  if (
    !isRecord(restored) ||
    restored.format !== "forma-backup" ||
    restored.version !== 1 ||
    !Array.isArray(restored.routines) ||
    !Array.isArray(restored.sessions) ||
    !restored.routines.every(isWorkoutRoutine) ||
    !restored.sessions.every(isWorkoutSession)
  ) {
    throw new Error("El archivo no es un respaldo de Forma válido.");
  }

  const database = await openDatabase();
  const transaction = database.transaction(
    [ROUTINES_STORE, SESSIONS_STORE],
    "readwrite",
  );
  const completion = transactionComplete(transaction);
  const routines = transaction.objectStore(ROUTINES_STORE);
  const sessions = transaction.objectStore(SESSIONS_STORE);
  routines.clear();
  sessions.clear();
  restored.routines.forEach((routine) => routines.put(routine));
  restored.sessions.forEach((session) => sessions.put(session));
  await completion;
}

async function getAllSessions(): Promise<WorkoutSession[]> {
  const database = await openDatabase();
  const transaction = database.transaction(SESSIONS_STORE, "readonly");
  const completion = transactionComplete(transaction);
  const request = transaction.objectStore(SESSIONS_STORE).getAll();
  const [sessions] = await Promise.all([requestResult(request), completion]);
  return sessions as WorkoutSession[];
}

async function serializeValue(value: unknown): Promise<unknown> {
  if (value instanceof Blob) {
    const bytes = new Uint8Array(await value.arrayBuffer());
    let binary = "";
    const chunkSize = 32_768;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(
        ...bytes.subarray(offset, offset + chunkSize),
      );
    }
    return {
      __formaBlob: true,
      mimeType: value.type,
      data: btoa(binary),
    };
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => serializeValue(item)));
  }
  if (isRecord(value)) {
    const entries = await Promise.all(
      Object.entries(value).map(async ([key, item]) => [
        key,
        await serializeValue(item),
      ]),
    );
    return Object.fromEntries(entries);
  }
  return value;
}

async function deserializeValue(value: unknown): Promise<unknown> {
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => deserializeValue(item)));
  }
  if (!isRecord(value)) return value;

  if (value.__formaBlob === true) {
    if (
      typeof value.mimeType !== "string" ||
      typeof value.data !== "string"
    ) {
      throw new Error("El respaldo contiene una imagen no válida.");
    }
    const binary = atob(value.data);
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0),
    );
    return new Blob([bytes], { type: value.mimeType });
  }

  const entries = await Promise.all(
    Object.entries(value).map(async ([key, item]) => [
      key,
      await deserializeValue(item),
    ]),
  );
  return Object.fromEntries(entries);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
        isOptionalBlob(exercise.image) &&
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
        isOptionalBlob(exercise.image) &&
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

function isOptionalBlob(value: unknown): value is Blob | undefined {
  return value === undefined || value instanceof Blob;
}
