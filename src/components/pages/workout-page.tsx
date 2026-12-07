"use client";

import Image from "next/image";
import { AppButton } from "@/components/atoms/app-button";
import { AppIcon as Icon, type IconName } from "@/components/atoms/app-icon";
import { PageHeading } from "@/components/molecules/page-heading";
import { SignOutButton } from "@/components/molecules/sign-out-button";
import { StatCard } from "@/components/molecules/stat-card";
import { useAuth } from "@/components/providers/auth-provider";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  deleteSession,
  deleteRoutine as deleteRoutineFromDb,
  exportUserData,
  getActiveSession,
  getRoutines,
  getSavedSessions,
  importUserData,
  saveRoutine as saveRoutineToDb,
  saveSession,
} from "@/lib/firestore-db";
import { imageFileToDataUrl } from "@/lib/image-data";
import type {
  LoggedSet,
  PlannedSet,
  RoutineExercise,
  WorkoutRoutine,
  WorkoutSession,
} from "@/lib/workout-types";

type Screen = "home" | "routines" | "progress" | "training";
const WEEKDAYS = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

const WEEKDAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function weekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function dateInWeek(date: Date, index: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - weekdayIndex(date) + index,
  );
}

function createId(): string {
  return crypto.randomUUID();
}

function formatDate(timestamp: number, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(
    "es-MX",
    options ?? { day: "numeric", month: "short" },
  ).format(timestamp);
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function notifyRestComplete() {
  if ("vibrate" in navigator) {
    navigator.vibrate([160, 70, 160]);
  }
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification("Descanso terminado", {
        body: "Cuando estés listo, continúa con tu siguiente serie.",
        icon: "/icon.svg",
        tag: "forma-rest-complete",
      });
    } catch (error) {
      console.error("No se pudo mostrar el aviso de descanso.", error);
    }
  }
}

export function WorkoutPage({
  readOnly = false,
  onExit,
}: {
  readOnly?: boolean;
  onExit?: () => void;
}) {
  const { user, profile } = useAuth();
  const [screen, setScreen] = useState<Screen>("home");
  const [routines, setRoutines] = useState<WorkoutRoutine[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [activeSession, setActiveSession] = useState<WorkoutSession | null>(
    null,
  );
  const [dataUserId, setDataUserId] = useState<string | null>(null);
  const [storageError, setStorageError] = useState("");
  const [toast, setToast] = useState("");
  const [editingRoutine, setEditingRoutine] = useState<WorkoutRoutine | null>(
    null,
  );
  const [isOnline, setIsOnline] = useState(true);
  const [clock, setClock] = useState(0);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermission>("default");
  const [currentDate, setCurrentDate] = useState<Date | null>(null);
  const processedRestEnd = useRef<number | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const todayIndex = currentDate ? weekdayIndex(currentDate) : 0;
  const todayRoutines = routines.filter(
    (routine) => routine.dayOfWeek === todayIndex,
  );

  useEffect(() => {
    if (!user || !profile) return;

    let mounted = true;
    Promise.all([
      getRoutines(user.uid, Boolean(profile.trainerId)),
      getSavedSessions(user.uid),
      getActiveSession(user.uid),
    ])
      .then(([savedRoutines, savedSessions, savedActiveSession]) => {
        if (!mounted) return;
        setStorageError("");
        setRoutines(savedRoutines);
        setSessions(savedSessions);
        setActiveSession(savedActiveSession ?? null);
      })
      .catch((error: unknown) => {
        if (mounted) {
          setStorageError(
            error instanceof Error
              ? error.message
              : "No se pudieron cargar tus datos de Firestore.",
          );
        }
      })
      .finally(() => {
        if (mounted) setDataUserId(user.uid);
      });

    return () => {
      mounted = false;
    };
  }, [profile, user]);

  useEffect(() => {
    const initializeBrowserState = () => {
      const now = new Date();
      setCurrentDate(now);
      setClock(now.getTime());
      if ("Notification" in window) {
        setNotificationPermission(Notification.permission);
      }
      setIsOnline(navigator.onLine);
    };
    const initializationFrame = window.requestAnimationFrame(
      initializeBrowserState,
    );
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const dateRefresh = window.setInterval(
      () => setCurrentDate(new Date()),
      60_000,
    );
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("No se pudo registrar el service worker.", error);
      });
    }

    return () => {
      window.cancelAnimationFrame(initializationFrame);
      window.clearInterval(dateRefresh);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!activeSession?.restEndsAt) return;

    const interval = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [activeSession?.restEndsAt]);

  const saveActiveSession = useCallback(
    (next: WorkoutSession) => {
      if (!user) {
        setStorageError("Inicia sesión para guardar tu entrenamiento.");
        return;
      }
      setActiveSession(next);
      saveSession(user.uid, next).catch((error: unknown) => {
        setStorageError(
          error instanceof Error
            ? error.message
            : "No se pudo guardar la sesión en Firestore.",
        );
      });
    },
    [user],
  );

  const completeSession = useCallback(
    (session: WorkoutSession, status: "completed" | "incomplete" = "completed") => {
      if (!user) {
        setStorageError("Inicia sesión para guardar tu entrenamiento.");
        return;
      }
      const finished: WorkoutSession = {
        ...session,
        status,
        finishedAt: Date.now(),
        restEndsAt: undefined,
        exercises: session.exercises.map((exercise) => {
          const savedExercise = { ...exercise };
          delete savedExercise.image;
          return savedExercise;
        }),
      };
      saveSession(user.uid, finished)
        .then(() => {
          setActiveSession(null);
          setSessions((current) =>
            [finished, ...current.filter((item) => item.id !== finished.id)].sort(
              (left, right) => right.startedAt - left.startedAt,
            ),
          );
          setScreen(status === "completed" ? "progress" : "home");
          setToast(
            status === "completed"
              ? "Entrenamiento guardado en tu historial."
              : "Sesión parcial guardada en tu historial.",
          );
        })
        .catch((error: unknown) => {
          setStorageError(
            error instanceof Error
              ? error.message
              : "No se pudo guardar la sesión en Firestore.",
          );
        });
    },
    [user],
  );

  const advanceAfterRest = useCallback(
    (session: WorkoutSession) => {
      const exercise = session.exercises[session.currentExerciseIndex];
      if (!exercise) return;

      if (session.currentSetIndex + 1 < exercise.sets.length) {
        saveActiveSession({
          ...session,
          currentSetIndex: session.currentSetIndex + 1,
          restEndsAt: undefined,
        });
        return;
      }

      if (session.currentExerciseIndex + 1 < session.exercises.length) {
        saveActiveSession({
          ...session,
          currentExerciseIndex: session.currentExerciseIndex + 1,
          currentSetIndex: 0,
          restEndsAt: undefined,
        });
        return;
      }

      completeSession(session);
    },
    [completeSession, saveActiveSession],
  );

  useEffect(() => {
    const restEndsAt = activeSession?.restEndsAt;
    if (!activeSession || !restEndsAt) return;

    const timeout = window.setTimeout(() => {
      if (processedRestEnd.current === restEndsAt) return;
      processedRestEnd.current = restEndsAt;
      notifyRestComplete();
      advanceAfterRest(activeSession);
    }, Math.max(0, restEndsAt - Date.now()));

    return () => window.clearTimeout(timeout);
  }, [activeSession, advanceAfterRest]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const persistRoutine = async (routine: WorkoutRoutine) => {
    if (readOnly) {
      throw new Error("Tu entrenador administra estas rutinas.");
    }
    if (!user) throw new Error("Inicia sesión para guardar tus rutinas.");
    try {
      await saveRoutineToDb(user.uid, routine);
      setRoutines((current) => {
        const next = current.filter((item) => item.id !== routine.id);
        next.push(routine);
        return next.sort(
          (left, right) =>
            left.dayOfWeek - right.dayOfWeek ||
            left.name.localeCompare(right.name),
        );
      });
      setEditingRoutine(null);
      setToast("Rutina guardada en tu cuenta.");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la rutina en Firestore.",
      );
      throw error;
    }
  };

  const removeRoutine = async (routine: WorkoutRoutine) => {
    if (readOnly) return;
    if (!user) {
      setStorageError("Inicia sesión para administrar tus rutinas.");
      return;
    }
    if (
      !window.confirm(
        `¿Eliminar la rutina "${routine.name}"? El historial de entrenamientos no se borrará.`,
      )
    ) {
      return;
    }

    try {
      await deleteRoutineFromDb(user.uid, routine.id);
      setRoutines((current) =>
        current.filter((item) => item.id !== routine.id),
      );
      setToast("Rutina eliminada.");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "No se pudo eliminar la rutina.",
      );
    }
  };

  const startWorkout = (routine: WorkoutRoutine) => {
    if (activeSession?.status === "active") {
      setScreen("training");
      return;
    }

    const nextSession: WorkoutSession = {
      id: createId(),
      routineId: routine.id,
      routineName: routine.name,
      startedAt: Date.now(),
      status: "active",
      currentExerciseIndex: 0,
      currentSetIndex: 0,
      exercises: routine.exercises.map((exercise) => ({
        routineExerciseId: exercise.id,
        name: exercise.name,
        image: exercise.image,
        restBetweenSetsSeconds: exercise.restBetweenSetsSeconds,
        restAfterExerciseSeconds: exercise.restAfterExerciseSeconds,
        sets: exercise.sets.map((set) => ({
          id: set.id,
          targetRepetitions: set.repetitions,
          targetLoadKg: set.loadKg,
          repetitions: set.repetitions,
          loadKg: set.loadKg,
          completed: false,
        })),
      })),
    };

    saveActiveSession(nextSession);
    setScreen("training");
  };

  const updateCurrentSet = (changes: Partial<LoggedSet>) => {
    if (!activeSession) return;
    const exercises = activeSession.exercises.map((exercise, exerciseIndex) =>
      exerciseIndex === activeSession.currentExerciseIndex
        ? {
            ...exercise,
            sets: exercise.sets.map((set, setIndex) =>
              setIndex === activeSession.currentSetIndex
                ? { ...set, ...changes }
                : set,
            ),
          }
        : exercise,
    );
    saveActiveSession({ ...activeSession, exercises });
  };

  const completeCurrentSet = () => {
    if (!activeSession) return;

    const currentExercise =
      activeSession.exercises[activeSession.currentExerciseIndex];
    const currentSet = currentExercise?.sets[activeSession.currentSetIndex];
    if (!currentExercise || !currentSet) return;

    const exercises = activeSession.exercises.map((exercise, exerciseIndex) =>
      exerciseIndex === activeSession.currentExerciseIndex
        ? {
            ...exercise,
            sets: exercise.sets.map((set, setIndex) =>
              setIndex === activeSession.currentSetIndex
                ? { ...set, completed: true }
                : set,
            ),
          }
        : exercise,
    );
    const updatedSession = { ...activeSession, exercises };
    const isLastSet =
      activeSession.currentSetIndex === currentExercise.sets.length - 1;
    const isLastExercise =
      activeSession.currentExerciseIndex ===
      activeSession.exercises.length - 1;
    const restSeconds = isLastSet
      ? currentExercise.restAfterExerciseSeconds
      : currentExercise.restBetweenSetsSeconds;

    if (isLastSet && isLastExercise) {
      completeSession(updatedSession);
      return;
    }

    if (restSeconds > 0) {
      processedRestEnd.current = null;
      saveActiveSession({
        ...updatedSession,
        restEndsAt: Date.now() + restSeconds * 1000,
      });
      return;
    }

    advanceAfterRest(updatedSession);
  };

  const abandonWorkout = () => {
    if (!activeSession) return;
    const completedSets = activeSession.exercises.reduce(
      (total, exercise) =>
        total + exercise.sets.filter((set) => set.completed).length,
      0,
    );
    const confirmation =
      completedSets > 0
        ? `¿Terminar esta sesión? Se conservarán las ${completedSets} series registradas.`
        : "¿Descartar esta sesión sin datos registrados?";
    if (!window.confirm(confirmation)) return;

    if (completedSets === 0) {
      if (!user) return;
      setActiveSession(null);
      deleteSession(user.uid, activeSession.id).catch((error: unknown) => {
        setStorageError(
          error instanceof Error
            ? error.message
            : "No se pudo limpiar la sesión activa.",
        );
      });
    } else {
      completeSession(activeSession, "incomplete");
    }
    setScreen("home");
  };

  const enableNotifications = async () => {
    if (!("Notification" in window)) {
      setToast("Este navegador no admite notificaciones.");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    setToast(
      permission === "granted"
        ? "Avisos de descanso activados."
        : "El navegador no permitió activar los avisos.",
    );
  };

  const downloadBackup = async () => {
    if (!user) {
      setStorageError("Inicia sesión para respaldar tus datos.");
      return;
    }
    try {
      const file = await exportUserData(user.uid);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `forma-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast("Respaldo descargado.");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "No se pudo crear el respaldo.",
      );
    }
  };

  const restoreBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!user) {
      setStorageError("Inicia sesión para restaurar tus datos.");
      event.target.value = "";
      return;
    }
    if (readOnly) {
      setStorageError("Tu entrenador administra las rutinas de esta cuenta.");
      event.target.value = "";
      return;
    }
    if (!window.confirm("Restaurar reemplazará los datos actuales de tu cuenta. ¿Continuar?")) {
      event.target.value = "";
      return;
    }

    try {
      await importUserData(user.uid, file);
      const [savedRoutines, savedSessions, savedActiveSession] =
        await Promise.all([
          getRoutines(user.uid),
          getSavedSessions(user.uid),
          getActiveSession(user.uid),
        ]);
      setRoutines(savedRoutines);
      setSessions(savedSessions);
      setActiveSession(savedActiveSession ?? null);
      setToast("Respaldo restaurado correctamente.");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "No se pudo restaurar el respaldo.",
      );
    } finally {
      event.target.value = "";
    }
  };

  const weeklyCount = useMemo(() => {
    if (!currentDate) return 0;
    const weekStart = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth(),
      currentDate.getDate() - weekdayIndex(currentDate),
    ).getTime();
    return sessions.filter((session) => session.startedAt >= weekStart).length;
  }, [currentDate, sessions]);

  const activeRestSeconds =
    activeSession?.restEndsAt !== undefined
      ? Math.max(0, Math.ceil((activeSession.restEndsAt - clock) / 1000))
      : 0;

  const startNewRoutine = (dayOfWeek = todayIndex) => {
    if (readOnly) return;
    setEditingRoutine({
      id: createId(),
      name: "",
      dayOfWeek,
      exercises: [],
      updatedAt: Date.now(),
    });
  };

  if (!user) {
    return (
      <main className="loading-screen">
        <p>Comprobando tu cuenta...</p>
      </main>
    );
  }

  if (dataUserId !== user.uid || !currentDate) {
    return (
      <main className="loading-screen">
        <div className="loading-mark">
          <Icon name="dumbbell" size={28} />
        </div>
        <p>Preparando tu espacio de entrenamiento...</p>
      </main>
    );
  }

  return (
    <div className="app-frame">
      <aside className="sidebar">
        <a
          className="brand-lockup"
          href="#inicio"
          onClick={(event) => {
            event.preventDefault();
            setScreen("home");
          }}
        >
          <span className="brand-mark">
            <Icon name="dumbbell" size={21} />
          </span>
          <span>
            <strong>forma</strong>
            <small>ENTRENAMIENTO PERSONAL</small>
          </span>
        </a>

        <div className="sidebar-label">MENÚ</div>
        <nav className="main-nav" aria-label="Navegación principal">
          <NavButton
            active={screen === "home"}
            icon="home"
            label="Resumen"
            onClick={() => setScreen("home")}
          />
          <NavButton
            active={screen === "routines"}
            icon="calendar"
            label="Mis rutinas"
            onClick={() => setScreen("routines")}
          />
          <NavButton
            active={screen === "progress"}
            icon="chart"
            label="Mi progreso"
            onClick={() => setScreen("progress")}
          />
          {onExit && (
            <NavButton
              active={false}
              icon="arrow"
              label="Alumnos"
              onClick={onExit}
            />
          )}
        </nav>

        <div className="sidebar-spacer" />
        <div className="offline-card">
          <div className="offline-card-icon">
            <Icon name={isOnline ? "wifi" : "wifi"} size={17} />
          </div>
          <div>
            <strong>{isOnline ? "Cuenta sincronizada" : "Sin conexión"}</strong>
            <span>
              {isOnline
                ? "Rutinas y progreso en Firestore"
                : "Conéctate para cargar o guardar cambios"}
            </span>
          </div>
          <span
            className={`status-dot ${isOnline ? "status-dot-online" : ""}`}
            aria-label={isOnline ? "Con conexión" : "Sin conexión"}
          />
        </div>
        <AppButton className="backup-button" onClick={downloadBackup}>
          <Icon name="download" size={17} />
          Descargar respaldo
        </AppButton>
        {!readOnly && (
          <AppButton
            className="backup-button"
            onClick={() => backupInputRef.current?.click()}
          >
            <Icon name="upload" size={17} />
            Restaurar respaldo
          </AppButton>
        )}
        <input
          ref={backupInputRef}
          type="file"
          accept="application/json,.json"
          onChange={restoreBackup}
          hidden
        />
        <div className="sidebar-footer">
          <span className="avatar">
            {(user.displayName ?? user.email ?? "F").slice(0, 1).toUpperCase()}
          </span>
          <span>
            <strong>{user.displayName ?? "Tu cuenta"}</strong>
            <small>{user.email}</small>
          </span>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand-mark">
              <Icon name="dumbbell" size={19} />
            </span>
            <strong>forma</strong>
          </div>
          <div className="topbar-context">
            <span className="connection-indicator">
              <span className={`status-dot ${isOnline ? "status-dot-online" : ""}`} />
              {isOnline ? "Sincronizado con Firestore" : "Sin conexión"}
            </span>
          </div>
          <div className="topbar-date">
            <span className="topbar-date-icon">
              <Icon name="calendar" size={17} />
            </span>
            {new Intl.DateTimeFormat("es-MX", {
              weekday: "short",
              day: "numeric",
              month: "short",
            }).format(currentDate)}
          </div>
          <SignOutButton />
        </header>

        {storageError && (
          <div className="error-banner" role="alert">
            <span>{storageError}</span>
            <AppButton
              aria-label="Cerrar mensaje"
              onClick={() => setStorageError("")}
            >
              <Icon name="close" size={17} />
            </AppButton>
          </div>
        )}

        {activeSession && screen !== "training" && (
          <AppButton
            className="resume-banner"
            onClick={() => setScreen("training")}
          >
            <span className="resume-banner-icon">
              <Icon name="play" size={16} />
            </span>
            <span>
              <strong>Entrenamiento en curso</strong>
              <small>{activeSession.routineName} · continúa donde lo dejaste</small>
            </span>
            <Icon name="arrow" size={18} />
          </AppButton>
        )}

        {screen === "home" && (
          <Dashboard
            currentDate={currentDate}
            routines={routines}
            sessions={sessions}
            todayRoutines={todayRoutines}
            todayIndex={todayIndex}
            weeklyCount={weeklyCount}
            readOnly={readOnly}
            onCreateRoutine={startNewRoutine}
            onStartWorkout={startWorkout}
            onEditRoutine={(routine) => setEditingRoutine(routine)}
            onGoToRoutines={() => setScreen("routines")}
            onGoToProgress={() => setScreen("progress")}
          />
        )}

        {screen === "routines" && (
          <RoutinesView
            currentDate={currentDate}
            routines={routines}
            readOnly={readOnly}
            onCreateRoutine={startNewRoutine}
            onEditRoutine={(routine) => setEditingRoutine(routine)}
            onDeleteRoutine={removeRoutine}
            onStartWorkout={startWorkout}
            onExportBackup={downloadBackup}
            onRestoreBackup={() => backupInputRef.current?.click()}
          />
        )}

        {screen === "progress" && (
          <ProgressView sessions={sessions} routines={routines} />
        )}

        {screen === "training" && activeSession && (
          <TrainingView
            session={activeSession}
            restSeconds={activeRestSeconds}
            notificationPermission={notificationPermission}
            onEnableNotifications={enableNotifications}
            onUpdateSet={updateCurrentSet}
            onCompleteSet={completeCurrentSet}
            onAbandon={abandonWorkout}
            onFinishRest={() => advanceAfterRest(activeSession)}
          />
        )}

        {screen === "training" && !activeSession && (
          <EmptyTraining onGoHome={() => setScreen("home")} />
        )}

        <footer className="page-footer">
          <span>FORMA · TU PROGRESO, A TU RITMO</span>
          <span>
            <span className="footer-lock">◆</span> Tus datos están protegidos por tu cuenta
          </span>
        </footer>
      </main>

      <nav className="mobile-nav" aria-label="Navegación">
        <NavButton
          active={screen === "home"}
          icon="home"
          label="Inicio"
          onClick={() => setScreen("home")}
          compact
        />
        <NavButton
          active={screen === "routines"}
          icon="calendar"
          label="Rutinas"
          onClick={() => setScreen("routines")}
          compact
        />
        {activeSession ? (
          <NavButton
            active={screen === "training"}
            icon="play"
            label="Entrenar"
            onClick={() => setScreen("training")}
            compact
          />
        ) : (
          <NavButton
            active={screen === "progress"}
            icon="chart"
            label="Progreso"
            onClick={() => setScreen("progress")}
            compact
          />
        )}
        {activeSession && (
          <NavButton
            active={screen === "progress"}
            icon="chart"
            label="Progreso"
            onClick={() => setScreen("progress")}
            compact
          />
        )}
      </nav>

      {editingRoutine && !readOnly && (
        <RoutineEditor
          routine={editingRoutine}
          onCancel={() => setEditingRoutine(null)}
          onSave={persistRoutine}
        />
      )}

      {toast && (
        <div className="toast-message" role="status">
          <span className="toast-check">
            <Icon name="check" size={15} />
          </span>
          {toast}
        </div>
      )}
    </div>
  );
}

function NavButton({
  active,
  icon,
  label,
  onClick,
  compact = false,
}: {
  active: boolean;
  icon: IconName;
  label: string;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <AppButton
      className={`nav-button ${active ? "nav-button-active" : ""} ${compact ? "nav-button-compact" : ""}`}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
    >
      <Icon name={icon} size={19} />
      <span>{label}</span>
    </AppButton>
  );
}

function Dashboard({
  currentDate,
  routines,
  sessions,
  todayRoutines,
  todayIndex,
  weeklyCount,
  readOnly,
  onCreateRoutine,
  onStartWorkout,
  onEditRoutine,
  onGoToRoutines,
  onGoToProgress,
}: {
  currentDate: Date;
  routines: WorkoutRoutine[];
  sessions: WorkoutSession[];
  todayRoutines: WorkoutRoutine[];
  todayIndex: number;
  weeklyCount: number;
  readOnly: boolean;
  onCreateRoutine: (day: number) => void;
  onStartWorkout: (routine: WorkoutRoutine) => void;
  onEditRoutine: (routine: WorkoutRoutine) => void;
  onGoToRoutines: () => void;
  onGoToProgress: () => void;
}) {
  const lastSession = sessions[0];
  const totalSets = sessions.reduce(
    (total, session) =>
      total +
      session.exercises.reduce(
        (exerciseTotal, exercise) =>
          exerciseTotal + exercise.sets.filter((set) => set.completed).length,
        0,
      ),
    0,
  );

  return (
    <div className="page-body">
      <PageHeading
        eyebrow={new Intl.DateTimeFormat("es-MX", {
          weekday: "long",
          day: "numeric",
          month: "long",
        }).format(currentDate)}
        title="Tu entrenamiento, a tu ritmo."
        description={
          readOnly
            ? "Tu entrenador organiza tus rutinas; puedes registrar tus sesiones."
            : "Cada sesión cuenta. Hoy es un buen día para avanzar."
        }
        action={
          !readOnly && (
          <AppButton
            className="button button-primary"
            onClick={() => onCreateRoutine(todayIndex)}
          >
            <Icon name="plus" size={17} />
            Nueva rutina
          </AppButton>
          )
        }
      />

      <section className="hero-panel">
        <div className="hero-content">
          <div className="hero-kicker">
            <span className="hero-kicker-dot" />
            CONSTANCIA SOBRE INTENSIDAD
          </div>
          <h2>Un paso a la vez.<br />Más fuerte cada semana.</h2>
          <p>
            Registra lo que haces hoy. Tu progreso se construye repetición a
            repetición.
          </p>
          <AppButton className="hero-link" onClick={onGoToProgress}>
            Ver mi progreso <Icon name="arrow" size={16} />
          </AppButton>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-ring hero-ring-one" />
          <div className="hero-ring hero-ring-two" />
          <div className="hero-art-core">
            <Icon name="dumbbell" size={53} />
          </div>
          <span className="hero-art-caption">MOVE WITH INTENTION</span>
          <span className="hero-spark hero-spark-one">✳</span>
          <span className="hero-spark hero-spark-two">✳</span>
        </div>
        <div className="hero-index">01 <span>/ 03</span></div>
      </section>

      <section className="stats-grid" aria-label="Resumen de actividad">
        <StatCard
          icon="calendar"
          label="Sesiones esta semana"
          value={String(weeklyCount).padStart(2, "0")}
          accent="mint"
          footnote={weeklyCount === 1 ? "Vas por buen camino" : "Un día a la vez"}
        />
        <StatCard
          icon="dumbbell"
          label="Series registradas"
          value={String(totalSets).padStart(2, "0")}
          accent="blue"
          footnote="Cada repetición suma"
        />
        <StatCard
          icon="chart"
          label="Rutinas creadas"
          value={String(routines.length).padStart(2, "0")}
          accent="orange"
          footnote="Hechas por ti"
        />
      </section>

      <section className="dashboard-lower">
        <div className="section-panel today-panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">TU PLAN SEMANAL</div>
              <h2>Hoy · {WEEKDAYS[todayIndex]}</h2>
            </div>
            <AppButton className="text-button" onClick={onGoToRoutines}>
              Ver semana <Icon name="arrow" size={15} />
            </AppButton>
          </div>

          {todayRoutines.length > 0 ? (
            <div className="today-routines">
              {todayRoutines.map((routine, index) => (
                <article className="today-routine-card" key={routine.id}>
                  <div className={`routine-glyph routine-glyph-${index % 3}`}>
                    <Icon name="dumbbell" size={20} />
                  </div>
                  <div className="today-routine-info">
                    <div className="routine-card-kicker">
                      RUTINA {String(index + 1).padStart(2, "0")}
                    </div>
                    <h3>{routine.name}</h3>
                    <span>
                      {routine.exercises.length} ejercicios
                      <span className="inline-dot">·</span>
                      {routine.exercises.reduce(
                        (total, item) => total + item.sets.length,
                        0,
                      )}{" "}
                      series
                    </span>
                  </div>
                  {!readOnly && (
                    <AppButton
                      className="icon-button edit-routine-button"
                      aria-label={`Editar ${routine.name}`}
                      onClick={() => onEditRoutine(routine)}
                    >
                      <Icon name="edit" size={17} />
                    </AppButton>
                  )}
                  <AppButton
                    className="button button-dark"
                    onClick={() => onStartWorkout(routine)}
                  >
                    <Icon name="play" size={15} />
                    Iniciar
                  </AppButton>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-plan">
              <div className="empty-plan-illustration">
                <Icon name="calendar" size={25} />
              </div>
              <div>
                <strong>
                  {readOnly ? "No tienes una rutina asignada para hoy" : "Tu día todavía está libre"}
                </strong>
                <p>
                  {readOnly
                    ? "Tu entrenador puede asignarte una rutina para este día."
                    : "Crea una rutina o revisa los otros días de la semana."}
                </p>
              </div>
              {!readOnly && (
                <AppButton
                  className="button button-outline"
                  onClick={() => onCreateRoutine(todayIndex)}
                >
                  <Icon name="plus" size={16} />
                  Crear rutina
                </AppButton>
              )}
            </div>
          )}

          {todayRoutines.length === 0 && routines.length > 0 && (
            <div className="next-routine-note">
              <span className="note-line" />
              <span>
                Próxima rutina:{" "}
                <strong>
                  {WEEKDAYS[
                    routines
                      .slice()
                      .sort(
                        (left, right) =>
                          (left.dayOfWeek - todayIndex + 7) % 7 -
                          (right.dayOfWeek - todayIndex + 7) % 7,
                      )[0].dayOfWeek
                  ]}
                </strong>
              </span>
              <AppButton className="text-button" onClick={onGoToRoutines}>
                Ajustar plan
              </AppButton>
            </div>
          )}
        </div>

        <aside className="section-panel activity-panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">REGISTRO RECIENTE</div>
              <h2>Actividad</h2>
            </div>
            {sessions.length > 0 && (
              <AppButton
                className="icon-button subtle-icon"
                aria-label="Ver todo el progreso"
                onClick={onGoToProgress}
              >
                <Icon name="arrow" size={17} />
              </AppButton>
            )}
          </div>
          {lastSession ? (
            <div className="activity-content">
              <div className="activity-date-block">
                <strong>{formatDate(lastSession.startedAt, { day: "2-digit" })}</strong>
                <span>
                  {formatDate(lastSession.startedAt, { month: "short" })}
                </span>
              </div>
              <div className="activity-details">
                <strong>{lastSession.routineName}</strong>
                <span>
                  {lastSession.exercises.length} ejercicios
                  <span className="inline-dot">·</span>
                  {lastSession.exercises.reduce(
                    (total, exercise) =>
                      total +
                      exercise.sets.filter((set) => set.completed).length,
                    0,
                  )}{" "}
                  series
                </span>
              </div>
              <span className="activity-check">
                <Icon name="check" size={15} />
              </span>
            </div>
          ) : (
            <div className="activity-empty">
              <span className="activity-empty-icon">
                <Icon name="chart" size={20} />
              </span>
              <p>Tu primera sesión aparecerá aquí.</p>
              <span>El progreso empieza cuando tú quieras.</span>
            </div>
          )}
          <div className="activity-footer">
            <span className="activity-footer-mark">✳</span>
            <span>Tu historial se guarda en tu cuenta de Forma.</span>
          </div>
        </aside>
      </section>

      <section className="week-strip-section">
        <div className="section-heading">
          <div>
            <div className="eyebrow">RITMO SEMANAL</div>
            <h2>Tu semana, en movimiento</h2>
          </div>
          <AppButton className="text-button" onClick={onGoToRoutines}>
            Ver semana <Icon name="arrow" size={15} />
          </AppButton>
        </div>
        <div className="week-strip">
          {WEEKDAYS.map((day, index) => {
            const dayRoutines = routines.filter(
              (routine) => routine.dayOfWeek === index,
            );
            return (
              <AppButton
                className={`week-day ${index === todayIndex ? "week-day-today" : ""}`}
                key={day}
                disabled={readOnly}
                onClick={() =>
                  dayRoutines[0]
                    ? onEditRoutine(dayRoutines[0])
                    : onCreateRoutine(index)
                }
              >
                <span className="week-day-name">{WEEKDAY_SHORT[index]}</span>
                <span className="week-day-number">
                  {dateInWeek(currentDate, index).getDate()}
                </span>
                <span className="week-day-marker">
                  {dayRoutines.length > 0 ? (
                    <span className="week-day-dot" />
                  ) : (
                    <span className="week-day-add">
                      <Icon name="plus" size={12} />
                    </span>
                  )}
                </span>
              </AppButton>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function RoutinesView({
  currentDate,
  routines,
  readOnly,
  onCreateRoutine,
  onEditRoutine,
  onDeleteRoutine,
  onStartWorkout,
  onExportBackup,
  onRestoreBackup,
}: {
  currentDate: Date;
  routines: WorkoutRoutine[];
  readOnly: boolean;
  onCreateRoutine: (day: number) => void;
  onEditRoutine: (routine: WorkoutRoutine) => void;
  onDeleteRoutine: (routine: WorkoutRoutine) => void;
  onStartWorkout: (routine: WorkoutRoutine) => void;
  onExportBackup: () => void;
  onRestoreBackup: () => void;
}) {
  return (
    <div className="page-body">
      <PageHeading
        eyebrow="PLAN PERSONAL"
        title="Mis rutinas"
        description={
          readOnly
            ? "Tu entrenador administra estas rutinas. Puedes consultarlas e iniciar tu entrenamiento."
            : "Organiza tus ejercicios a tu manera. Todo se guarda en tu cuenta."
        }
        action={
          !readOnly && <AppButton
            className="button button-primary"
            onClick={() => onCreateRoutine(weekdayIndex(currentDate))}
          >
            <Icon name="plus" size={17} />
            Crear rutina
          </AppButton>
        }
      />
      <div className="routine-intro-strip">
        <span className="routine-intro-icon">
          <Icon name="calendar" size={19} />
        </span>
        <p>
          <strong>Tu semana, tus reglas.</strong> Añade ejercicios sin catálogo,
          define tus series y ajusta los descansos.
        </p>
        <span className="local-badge">TU CUENTA</span>
      </div>

      <div className="routine-days-list">
        {WEEKDAYS.map((day, index) => {
          const dayRoutines = routines.filter(
            (routine) => routine.dayOfWeek === index,
          );
          return (
            <section className="routine-day-row" key={day}>
              <div className="routine-day-heading">
                <div className="routine-day-calendar">
                  <span>{WEEKDAY_SHORT[index]}</span>
                  <strong>
                    {dateInWeek(currentDate, index).getDate()}
                  </strong>
                </div>
                <div className="routine-day-label">
                  <strong>{day}</strong>
                  <span>
                    {dayRoutines.length
                      ? `${dayRoutines.length} ${dayRoutines.length === 1 ? "rutina" : "rutinas"}`
                      : "Día disponible"}
                  </span>
                </div>
              </div>
              <div className="routine-day-content">
                {dayRoutines.length > 0 ? (
                  dayRoutines.map((routine) => (
                    <article className="routine-list-card" key={routine.id}>
                      <span className="routine-list-glyph">
                        <Icon name="dumbbell" size={19} />
                      </span>
                      <div className="routine-list-info">
                        <strong>{routine.name}</strong>
                        <span>
                          {routine.exercises.length} ejercicios
                          <span className="inline-dot">·</span>
                          {routine.exercises.reduce(
                            (total, exercise) =>
                              total + exercise.sets.length,
                            0,
                          )}{" "}
                          series
                        </span>
                      </div>
                      <div className="routine-list-actions">
                        {!readOnly && (
                          <>
                            <AppButton
                              className="icon-button"
                              aria-label={`Editar ${routine.name}`}
                              onClick={() => onEditRoutine(routine)}
                            >
                              <Icon name="edit" size={17} />
                            </AppButton>
                            <AppButton
                              className="icon-button icon-button-danger"
                              aria-label={`Eliminar ${routine.name}`}
                              onClick={() => onDeleteRoutine(routine)}
                            >
                              <Icon name="trash" size={17} />
                            </AppButton>
                          </>
                        )}
                        <AppButton
                          className="button button-dark"
                          onClick={() => onStartWorkout(routine)}
                        >
                          <Icon name="play" size={15} />
                          Iniciar
                        </AppButton>
                      </div>
                    </article>
                  ))
                ) : (
                  readOnly ? (
                    <span className="add-routine-row">
                      Sin rutina asignada
                    </span>
                  ) : (
                    <AppButton
                      className="add-routine-row"
                      onClick={() => onCreateRoutine(index)}
                    >
                      <span className="add-routine-plus">
                        <Icon name="plus" size={17} />
                      </span>
                      Añadir una rutina para {day.toLowerCase()}
                    </AppButton>
                  )
                )}
              </div>
            </section>
          );
        })}
      </div>
      {routines.length === 0 && (
        <div className="routine-first-card">
          <div className="routine-first-art">
            <span className="routine-first-orbit" />
            <Icon name="dumbbell" size={40} />
          </div>
          <div>
            <div className="eyebrow">EMPIEZA A TU MANERA</div>
            <h2>Crea tu primera rutina</h2>
            <p>
              Añade los ejercicios que ya conoces, define tus series y deja que
              Forma registre cada avance.
            </p>
            {!readOnly && (
              <AppButton
                className="button button-primary"
                onClick={() => onCreateRoutine(weekdayIndex(currentDate))}
              >
                <Icon name="plus" size={17} />
                Crear mi primera rutina
              </AppButton>
            )}
          </div>
        </div>
      )}
      <section className="backup-section">
        <div className="backup-section-icon">
          <Icon name="download" size={18} />
        </div>
        <div>
          <div className="eyebrow">TUS DATOS EN LA NUBE</div>
          <h2>Respalda tu progreso</h2>
          <p>
            Descarga una copia de tus rutinas, sesiones e imágenes para
            conservarla o restaurarla en tu cuenta.
          </p>
        </div>
        <div className="backup-section-actions">
          {!readOnly && (
            <AppButton className="button button-outline" onClick={onRestoreBackup}>
              <Icon name="upload" size={15} />
              Restaurar
            </AppButton>
          )}
          <AppButton className="button button-dark" onClick={onExportBackup}>
            <Icon name="download" size={15} />
            Descargar
          </AppButton>
        </div>
      </section>
    </div>
  );
}

function TrainingView({
  session,
  restSeconds,
  notificationPermission,
  onEnableNotifications,
  onUpdateSet,
  onCompleteSet,
  onAbandon,
  onFinishRest,
}: {
  session: WorkoutSession;
  restSeconds: number;
  notificationPermission: NotificationPermission;
  onEnableNotifications: () => void;
  onUpdateSet: (changes: Partial<LoggedSet>) => void;
  onCompleteSet: () => void;
  onAbandon: () => void;
  onFinishRest: () => void;
}) {
  const currentExercise = session.exercises[session.currentExerciseIndex];
  const currentSet = currentExercise?.sets[session.currentSetIndex];
  const exerciseImageUrl = currentExercise?.image ?? "";
  const completedSets = session.exercises.reduce(
    (total, exercise) =>
      total + exercise.sets.filter((set) => set.completed).length,
    0,
  );
  const totalSets = session.exercises.reduce(
    (total, exercise) => total + exercise.sets.length,
    0,
  );
  const progress = totalSets ? (completedSets / totalSets) * 100 : 0;

  if (!currentExercise || !currentSet) {
    return <EmptyTraining onGoHome={onAbandon} />;
  }

  return (
    <div className="page-body training-page">
      <PageHeading
        eyebrow={`ENTRENAMIENTO · ${formatDate(session.startedAt, { weekday: "long", day: "numeric", month: "long" })}`}
        title={session.routineName}
        description="Registra cada serie. Tu progreso se guarda automáticamente."
        action={
          <AppButton className="button button-quiet" onClick={onAbandon}>
            Terminar sesión
          </AppButton>
        }
      />

      <div className="training-progress-card">
        <div className="training-progress-top">
          <span>
            <strong>{completedSets}</strong> de {totalSets} series completadas
          </span>
          <span>{Math.round(progress)}%</span>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label="Progreso del entrenamiento"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${progress}%` }} />
        </div>
        <div className="training-step-label">
          <span>
            EJERCICIO {String(session.currentExerciseIndex + 1).padStart(2, "0")}
          </span>
          <span>
            SERIE {String(session.currentSetIndex + 1).padStart(2, "0")} /{" "}
            {String(currentExercise.sets.length).padStart(2, "0")}
          </span>
        </div>
      </div>

      {session.restEndsAt ? (
        <section className="rest-card">
          <div className="rest-card-eyebrow">
            <span className="rest-live-dot" />
            DESCANSO EN CURSO
          </div>
          <div className="rest-timer">{formatDuration(restSeconds)}</div>
          <p>
            Respira. La siguiente serie estará lista cuando termine tu descanso.
          </p>
          <div className="rest-progress">
            <span
              style={{
                width: `${Math.min(100, Math.max(0, (restSeconds / Math.max(currentExercise.restBetweenSetsSeconds, currentExercise.restAfterExerciseSeconds, 1)) * 100))}%`,
              }}
            />
          </div>
          <div className="rest-actions">
            {notificationPermission !== "granted" && (
              <AppButton
                className="button button-light"
                onClick={onEnableNotifications}
              >
                <Icon name="bell" size={16} />
                Activar aviso
              </AppButton>
            )}
            <AppButton className="text-button rest-skip" onClick={onFinishRest}>
              Saltar descanso <Icon name="arrow" size={15} />
            </AppButton>
          </div>
          <div className="rest-note">
            <Icon name="clock" size={15} />
            El temporizador continúa en este dispositivo.
          </div>
        </section>
      ) : (
        <section className="active-exercise-card">
          <div className="active-exercise-header">
            <div className="active-exercise-number">
              {String(session.currentExerciseIndex + 1).padStart(2, "0")}
            </div>
            <div>
              <div className="eyebrow">EJERCICIO ACTUAL</div>
              <h2>{currentExercise.name}</h2>
              <span>
                Descanso entre series:{" "}
                {formatDuration(currentExercise.restBetweenSetsSeconds)}
              </span>
            </div>
            {exerciseImageUrl && (
              <Image
                className="training-exercise-image"
                src={exerciseImageUrl}
                alt={`Referencia para ${currentExercise.name}`}
                width={64}
                height={64}
                unoptimized
              />
            )}
          </div>
          <div className="set-table">
            <div className="set-table-head">
              <span>SERIE</span>
              <span>REPETICIONES</span>
              <span>CARGA (KG)</span>
              <span>ESTADO</span>
            </div>
            {currentExercise.sets.map((set, index) => (
              <div
                className={`set-table-row ${index === session.currentSetIndex ? "set-table-row-current" : ""} ${set.completed ? "set-table-row-done" : ""}`}
                key={set.id}
              >
                <span className="set-number-cell">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {index === session.currentSetIndex ? (
                  <>
                    <label className="set-input-wrap">
                      <input
                        aria-label="Repeticiones realizadas"
                        type="number"
                        min="0"
                        step="1"
                        value={set.repetitions}
                        onChange={(event) =>
                          onUpdateSet({
                            repetitions: Math.max(
                              0,
                              Number.parseInt(event.target.value || "0", 10),
                            ),
                          })
                        }
                      />
                      <span>reps</span>
                    </label>
                    <label className="set-input-wrap">
                      <input
                        aria-label="Carga utilizada en kilogramos"
                        type="number"
                        min="0"
                        step="0.5"
                        value={set.loadKg}
                        onChange={(event) =>
                          onUpdateSet({
                            loadKg: Math.max(
                              0,
                              Number.parseFloat(event.target.value || "0"),
                            ),
                          })
                        }
                      />
                      <span>kg</span>
                    </label>
                    <span className="set-status-current">EN CURSO</span>
                  </>
                ) : (
                  <>
                    <span className="set-value-cell">
                      {set.completed ? set.repetitions : set.targetRepetitions}{" "}
                      <small>reps</small>
                    </span>
                    <span className="set-value-cell">
                      {set.completed ? set.loadKg : set.targetLoadKg}{" "}
                      <small>kg</small>
                    </span>
                    <span
                      className={
                        set.completed ? "set-status-done" : "set-status-pending"
                      }
                    >
                      {set.completed ? (
                        <>
                          <Icon name="check" size={14} /> LISTA
                        </>
                      ) : (
                        "PENDIENTE"
                      )}
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>
          <AppButton className="button button-primary complete-set-button" onClick={onCompleteSet}>
            <Icon name="check" size={18} />
            Registrar serie y descansar
          </AppButton>
        </section>
      )}

      <section className="training-next-card">
        <div className="training-next-icon">
          <Icon name="calendar" size={18} />
        </div>
        <div>
          <strong>Tu sesión se guarda automáticamente</strong>
          <span>
            Puedes salir y volver; tu entrenamiento seguirá donde lo dejaste.
          </span>
        </div>
        <span className="local-badge">EN TU CUENTA</span>
      </section>
    </div>
  );
}

function EmptyTraining({ onGoHome }: { onGoHome: () => void }) {
  return (
    <div className="page-body">
      <PageHeading
        eyebrow="ENTRENAMIENTO"
        title="Aún no hay una sesión activa"
        description="Elige una rutina para empezar a registrar tu entrenamiento."
      />
      <div className="empty-state-card">
        <span className="empty-state-icon">
          <Icon name="play" size={27} />
        </span>
        <h2>Todo empieza con una rutina</h2>
        <p>
          Cuando inicies un entrenamiento, podrás registrar cada serie y cada
          descanso.
        </p>
        <AppButton className="button button-primary" onClick={onGoHome}>
          Volver al resumen <Icon name="arrow" size={16} />
        </AppButton>
      </div>
    </div>
  );
}

function ProgressView({
  sessions,
  routines,
}: {
  sessions: WorkoutSession[];
  routines: WorkoutRoutine[];
}) {
  const exerciseNames = Array.from(
    new Set(
      sessions.flatMap((session) => session.exercises.map((item) => item.name)),
    ),
  );
  const [selectedExercise, setSelectedExercise] = useState("");
  const [metric, setMetric] = useState<"loadKg" | "repetitions">("loadKg");
  const selectedExerciseValue = exerciseNames.includes(selectedExercise)
    ? selectedExercise
    : (exerciseNames[0] ?? "");

  const dataPoints = sessions
    .filter((session) =>
      session.exercises.some(
        (exercise) => exercise.name === selectedExerciseValue,
      ),
    )
    .slice()
    .reverse()
    .map((session) => {
      const exercise = session.exercises.find(
        (item) => item.name === selectedExerciseValue,
      );
      const sets = exercise?.sets.filter((set) => set.completed) ?? [];
      const best = sets.reduce(
        (value, set) => Math.max(value, set[metric]),
        0,
      );
      return { date: session.startedAt, value: best };
    });

  return (
    <div className="page-body">
      <PageHeading
        eyebrow="TU HISTORIAL"
        title="Mi progreso"
        description="Mira cómo avanzan tus cargas y repeticiones con cada sesión."
      />

      <section className="progress-summary-grid">
        <div className="progress-summary-card progress-summary-dark">
          <div className="progress-summary-top">
            <span className="progress-summary-icon">
              <Icon name="calendar" size={19} />
            </span>
            <span>SESIONES REGISTRADAS</span>
          </div>
          <div className="progress-summary-value">{sessions.length}</div>
          <div className="progress-summary-note">Tu constancia queda registrada.</div>
          <div className="summary-decoration">✳</div>
        </div>
        <div className="progress-summary-card">
          <div className="progress-summary-top">
            <span className="progress-summary-icon progress-summary-icon-mint">
              <Icon name="dumbbell" size={19} />
            </span>
            <span>EJERCICIOS EN TUS RUTINAS</span>
          </div>
          <div className="progress-summary-value progress-summary-value-dark">
            {new Set(routines.flatMap((routine) => routine.exercises.map((item) => item.name))).size}
          </div>
          <div className="progress-summary-note">Ejercicios creados por ti.</div>
          <div className="summary-decoration summary-decoration-mint">✳</div>
        </div>
      </section>

      <section className="chart-card">
        <div className="chart-heading">
          <div>
            <div className="eyebrow">EVOLUCIÓN EN EL TIEMPO</div>
            <h2>Tu progreso, fecha a fecha</h2>
          </div>
          <div className="chart-controls">
            <label className="select-control">
              <span className="sr-only">Ejercicio</span>
              <select
                value={selectedExerciseValue}
                onChange={(event) => setSelectedExercise(event.target.value)}
                disabled={!exerciseNames.length}
              >
                {exerciseNames.length === 0 ? (
                  <option value="">Sin ejercicios aún</option>
                ) : (
                  exerciseNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))
                )}
              </select>
              <Icon name="chevron" size={15} />
            </label>
            <div className="metric-switch" aria-label="Métrica">
              <AppButton
                className={metric === "loadKg" ? "metric-active" : ""}
                onClick={() => setMetric("loadKg")}
              >
                Carga
              </AppButton>
              <AppButton
                className={metric === "repetitions" ? "metric-active" : ""}
                onClick={() => setMetric("repetitions")}
              >
                Reps
              </AppButton>
            </div>
          </div>
        </div>
        {dataPoints.length > 0 ? (
          <ProgressChart
            points={dataPoints}
            unit={metric === "loadKg" ? "kg" : "reps"}
          />
        ) : (
          <div className="chart-empty">
            <span className="chart-empty-icon">
              <Icon name="chart" size={24} />
            </span>
            <strong>
              {sessions.length
                ? "Este ejercicio aún no tiene datos registrados"
                : "Tu gráfica aparecerá después de tu primer entrenamiento"}
            </strong>
            <span>
              Registra una sesión para ver tus cargas y repeticiones por fecha.
            </span>
          </div>
        )}
        <div className="chart-legend">
          <span className="chart-legend-dot" />
          <span>Mejor resultado por sesión</span>
          <span className="chart-legend-note">
            Solo tú tienes acceso a esta información.
          </span>
        </div>
      </section>

      <section className="history-card">
        <div className="section-heading">
          <div>
            <div className="eyebrow">REGISTRO PERSONAL</div>
            <h2>Sesiones anteriores</h2>
          </div>
          <span className="history-count">
            {String(sessions.length).padStart(2, "0")} SESIONES
          </span>
        </div>
        {sessions.length > 0 ? (
          <div className="history-list">
            {sessions.map((session, index) => {
              const setCount = session.exercises.reduce(
                (total, exercise) =>
                  total + exercise.sets.filter((set) => set.completed).length,
                0,
              );
              return (
                <article className="history-row" key={session.id}>
                  <div className="history-date">
                    <strong>
                      {formatDate(session.startedAt, { day: "2-digit" })}
                    </strong>
                    <span>
                      {formatDate(session.startedAt, {
                        weekday: "short",
                        month: "short",
                      })}
                    </span>
                  </div>
                  <div className={`history-index history-index-${index % 3}`}>
                    <Icon name="dumbbell" size={18} />
                  </div>
                  <div className="history-main">
                    <strong>{session.routineName}</strong>
                    <span>
                      {session.exercises.length} ejercicios
                      <span className="inline-dot">·</span>
                      {setCount} series registradas
                      {session.status === "incomplete" && (
                        <span className="session-partial-label">
                          <span className="inline-dot">·</span> sesión parcial
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="history-volume">
                    <span>{session.exercises.length}</span>
                    <small>EJERCICIOS</small>
                  </div>
                  <span className="history-done">
                    <Icon name="check" size={15} />
                  </span>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="history-empty">
            <span className="history-empty-icon">
              <Icon name="calendar" size={21} />
            </span>
            <div>
              <strong>Todavía no hay sesiones guardadas</strong>
              <span>Completa un entrenamiento y lo encontrarás aquí.</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function ProgressChart({
  points,
  unit,
}: {
  points: { date: number; value: number }[];
  unit: string;
}) {
  const width = 720;
  const height = 220;
  const padding = { top: 20, right: 24, bottom: 38, left: 44 };
  const values = points.map((point) => point.value);
  const maxValue = Math.max(...values, 1);
  const minValue = Math.min(...values, 0);
  const range = Math.max(maxValue - minValue, 1);
  const usableWidth = width - padding.left - padding.right;
  const usableHeight = height - padding.top - padding.bottom;
  const coordinates = points.map((point, index) => ({
    x:
      padding.left +
      (points.length === 1 ? usableWidth / 2 : (index / (points.length - 1)) * usableWidth),
    y:
      padding.top +
      usableHeight -
      ((point.value - minValue) / range) * usableHeight,
    ...point,
  }));
  const line = coordinates.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `${padding.left},${height - padding.bottom} ${line} ${width - padding.right},${height - padding.bottom}`;

  return (
    <div className="chart-canvas">
      <div className="chart-current-value">
        <strong>{points[points.length - 1].value}</strong>
        <span>{unit} · último registro</span>
      </div>
      <svg
        className="progress-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Gráfica de progreso en ${unit}`}
      >
        {[0, 1, 2, 3].map((step) => {
          const y = padding.top + (usableHeight / 3) * step;
          const value = maxValue - (range / 3) * step;
          return (
            <g key={step}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                className="chart-grid-line"
              />
              <text x="0" y={y + 4} className="chart-axis-label">
                {Math.round(value)}
              </text>
            </g>
          );
        })}
        {points.length > 1 && <polygon points={area} className="chart-area" />}
        {points.length > 1 && <polyline points={line} className="chart-line" />}
        {coordinates.map((point, index) => (
          <g key={`${point.date}-${index}`}>
            <circle
              cx={point.x}
              cy={point.y}
              r={index === coordinates.length - 1 ? 5 : 4}
              className={
                index === coordinates.length - 1
                  ? "chart-point chart-point-latest"
                  : "chart-point"
              }
            />
            {(coordinates.length < 6 ||
              index === 0 ||
              index === coordinates.length - 1 ||
              index % Math.ceil(coordinates.length / 5) === 0) && (
              <text
                x={point.x}
                y={height - 10}
                textAnchor="middle"
                className="chart-axis-label chart-date-label"
              >
                {formatDate(point.date)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function RoutineEditor({
  routine,
  onCancel,
  onSave,
}: {
  routine: WorkoutRoutine;
  onCancel: () => void;
  onSave: (routine: WorkoutRoutine) => Promise<void>;
}) {
  const [draft, setDraft] = useState<WorkoutRoutine>(() => ({
    ...routine,
    exercises: routine.exercises.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => ({ ...set })),
    })),
  }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const updateExercise = (
    exerciseId: string,
    update: (exercise: RoutineExercise) => RoutineExercise,
  ) => {
    setDraft((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) =>
        exercise.id === exerciseId ? update(exercise) : exercise,
      ),
    }));
  };

  const addExercise = () => {
    setDraft((current) => ({
      ...current,
      exercises: [
        ...current.exercises,
        {
          id: createId(),
          name: "",
          restBetweenSetsSeconds: 90,
          restAfterExerciseSeconds: 120,
          sets: [{ id: createId(), repetitions: 10, loadKg: 0 }],
        },
      ],
    }));
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      setError("Escribe un nombre para tu rutina.");
      return;
    }
    if (draft.exercises.length === 0) {
      setError("Añade al menos un ejercicio a la rutina.");
      return;
    }
    if (draft.exercises.some((exercise) => !exercise.name.trim())) {
      setError("Completa el nombre de cada ejercicio.");
      return;
    }
    if (draft.exercises.some((exercise) => exercise.sets.length === 0)) {
      setError("Cada ejercicio necesita al menos una serie.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await onSave({
        ...draft,
        name,
        exercises: draft.exercises.map((exercise) => ({
          ...exercise,
          name: exercise.name.trim(),
        })),
        updatedAt: Date.now(),
      });
    } catch {
      setError("No se pudo guardar en Firestore. Inténtalo de nuevo.");
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        className="routine-editor-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="routine-editor-title"
      >
        <div className="modal-heading">
          <div>
            <div className="eyebrow">PLAN PERSONAL</div>
            <h2 id="routine-editor-title">
              {routine.name ? "Editar rutina" : "Crear rutina"}
            </h2>
          </div>
          <AppButton
            className="icon-button modal-close"
            onClick={onCancel}
            aria-label="Cerrar editor"
          >
            <Icon name="close" size={20} />
          </AppButton>
        </div>

        <form onSubmit={handleSave} className="routine-editor-form">
          <div className="editor-basics">
            <label className="form-field form-field-grow">
              <span>Nombre de la rutina</span>
              <input
                autoFocus
                maxLength={60}
                placeholder="Ej. Tren superior"
                value={draft.name}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, name: event.target.value }))
                }
              />
            </label>
            <label className="form-field editor-day-select">
              <span>Día de la semana</span>
              <select
                value={draft.dayOfWeek}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    dayOfWeek: Number(event.target.value),
                  }))
                }
              >
                {WEEKDAYS.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="editor-section-heading">
            <div>
              <div className="eyebrow">TU SECUENCIA</div>
              <h3>Ejercicios y series</h3>
            </div>
            <span className="editor-count">
              {String(draft.exercises.length).padStart(2, "0")} EJERCICIOS
            </span>
          </div>

          <div className="editor-exercises">
            {draft.exercises.map((exercise, exerciseIndex) => (
              <article className="editor-exercise-card" key={exercise.id}>
                <div className="editor-exercise-top">
                  <span className="editor-exercise-number">
                    {String(exerciseIndex + 1).padStart(2, "0")}
                  </span>
                  <label className="form-field editor-exercise-name">
                    <span>Nombre del ejercicio</span>
                    <input
                      maxLength={80}
                      placeholder="Ej. Press de banca"
                      value={exercise.name}
                      onChange={(event) =>
                        updateExercise(exercise.id, (current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <AppButton
                    type="button"
                    className="icon-button icon-button-danger"
                    aria-label={`Eliminar ejercicio ${exercise.name || exerciseIndex + 1}`}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        exercises: current.exercises.filter(
                          (item) => item.id !== exercise.id,
                        ),
                      }))
                    }
                  >
                    <Icon name="trash" size={17} />
                  </AppButton>
                </div>

                <div className="editor-exercise-fields">
                  <label className="form-field">
                    <span>Descanso entre series</span>
                    <div className="number-with-unit">
                      <input
                        type="number"
                        min="0"
                        max="3600"
                        step="1"
                        value={exercise.restBetweenSetsSeconds}
                        onChange={(event) =>
                          updateExercise(exercise.id, (current) => ({
                            ...current,
                            restBetweenSetsSeconds: Math.min(
                              3600,
                              Math.max(0, Number(event.target.value)),
                            ),
                          }))
                        }
                      />
                      <span>seg</span>
                    </div>
                  </label>
                  <label className="form-field">
                    <span>Descanso al terminar</span>
                    <div className="number-with-unit">
                      <input
                        type="number"
                        min="0"
                        max="3600"
                        step="1"
                        value={exercise.restAfterExerciseSeconds}
                        onChange={(event) =>
                          updateExercise(exercise.id, (current) => ({
                            ...current,
                            restAfterExerciseSeconds: Math.min(
                              3600,
                              Math.max(0, Number(event.target.value)),
                            ),
                          }))
                        }
                      />
                      <span>seg</span>
                    </div>
                  </label>
                  <ExerciseImagePicker
                    image={exercise.image}
                    onChange={(image) =>
                      updateExercise(exercise.id, (current) => ({
                        ...current,
                        image,
                      }))
                    }
                  />
                </div>

                <div className="editor-sets">
                  <div className="editor-sets-heading">
                    <span>SERIE</span>
                    <span>REPETICIONES OBJETIVO</span>
                    <span>CARGA OBJETIVO (KG)</span>
                    <span />
                  </div>
                  {exercise.sets.map((set, setIndex) => (
                    <div className="editor-set-row" key={set.id}>
                      <span className="editor-set-index">
                        {String(setIndex + 1).padStart(2, "0")}
                      </span>
                      <label className="sr-only" htmlFor={`${set.id}-reps`}>
                        Repeticiones objetivo para serie {setIndex + 1}
                      </label>
                      <input
                        id={`${set.id}-reps`}
                        type="number"
                        min="1"
                        max="999"
                        step="1"
                        value={set.repetitions}
                        onChange={(event) =>
                          updateExercise(exercise.id, (current) => ({
                            ...current,
                            sets: current.sets.map((item) =>
                              item.id === set.id
                                ? {
                                    ...item,
                                    repetitions: Math.max(
                                      1,
                                      Number(event.target.value),
                                    ),
                                  }
                                : item,
                            ),
                          }))
                        }
                      />
                      <label className="sr-only" htmlFor={`${set.id}-load`}>
                        Carga objetivo en kilogramos para serie {setIndex + 1}
                      </label>
                      <input
                        id={`${set.id}-load`}
                        type="number"
                        min="0"
                        max="9999"
                        step="0.5"
                        value={set.loadKg}
                        onChange={(event) =>
                          updateExercise(exercise.id, (current) => ({
                            ...current,
                            sets: current.sets.map((item) =>
                              item.id === set.id
                                ? {
                                    ...item,
                                    loadKg: Math.max(
                                      0,
                                      Number(event.target.value),
                                    ),
                                  }
                                : item,
                            ),
                          }))
                        }
                      />
                      <AppButton
                        type="button"
                        className="icon-button set-remove-button"
                        aria-label={`Eliminar serie ${setIndex + 1}`}
                        disabled={exercise.sets.length === 1}
                        onClick={() =>
                          updateExercise(exercise.id, (current) => ({
                            ...current,
                            sets: current.sets.filter(
                              (item) => item.id !== set.id,
                            ),
                          }))
                        }
                      >
                        <Icon name="close" size={15} />
                      </AppButton>
                    </div>
                  ))}
                  <AppButton
                    type="button"
                    className="add-set-button"
                    onClick={() =>
                      updateExercise(exercise.id, (current) => {
                        const lastSet = current.sets[current.sets.length - 1];
                        const nextSet: PlannedSet = {
                          id: createId(),
                          repetitions: lastSet?.repetitions ?? 10,
                          loadKg: lastSet?.loadKg ?? 0,
                        };
                        return { ...current, sets: [...current.sets, nextSet] };
                      })
                    }
                  >
                    <Icon name="plus" size={15} />
                    Añadir serie
                  </AppButton>
                </div>
              </article>
            ))}
          </div>

          <AppButton
            type="button"
            className="add-exercise-button"
            onClick={addExercise}
          >
            <span className="add-exercise-plus">
              <Icon name="plus" size={18} />
            </span>
            <span>
              <strong>Añadir ejercicio</strong>
              <small>Escribe el nombre y configura tus series</small>
            </span>
          </AppButton>

          {error && (
            <div className="editor-error" role="alert">
              {error}
            </div>
          )}

          <div className="editor-footer">
            <span>
              <span className="footer-lock">◆</span> Se guarda en tu cuenta de Firebase
            </span>
            <div>
              <AppButton
                type="button"
                className="button button-quiet"
                onClick={onCancel}
              >
                Cancelar
              </AppButton>
              <AppButton
                className="button button-primary"
                type="submit"
                disabled={saving}
              >
                <Icon name="check" size={17} />
                {saving ? "Guardando..." : "Guardar rutina"}
              </AppButton>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}

function ExerciseImagePicker({
  image,
  onChange,
}: {
  image?: string;
  onChange: (image?: string) => void;
}) {
  const previewUrl = image ?? "";
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await imageFileToDataUrl(file);
      onChange(dataUrl);
      setError("");
    } catch (imageError) {
      setError(
        imageError instanceof Error
          ? imageError.message
          : "No se pudo procesar la imagen.",
      );
    } finally {
      event.target.value = "";
    }
  };

  return (
    <div className="image-picker">
      <span className="form-field-label">Imagen de referencia</span>
      <div className="image-picker-actions">
        {previewUrl ? (
          <div className="image-preview">
            <Image
              src={previewUrl}
              alt="Vista previa del ejercicio"
              width={48}
              height={48}
              unoptimized
            />
            <AppButton
              type="button"
              aria-label="Quitar imagen"
              onClick={() => {
                onChange(undefined);
                if (inputRef.current) inputRef.current.value = "";
              }}
            >
              <Icon name="close" size={13} />
            </AppButton>
          </div>
        ) : (
          <AppButton
            type="button"
            className="image-picker-button"
            onClick={() => inputRef.current?.click()}
          >
            <Icon name="image" size={16} />
            Añadir imagen
          </AppButton>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFile}
          hidden
        />
      </div>
      {error && <span className="image-picker-error">{error}</span>}
    </div>
  );
}
