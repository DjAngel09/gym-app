export interface PlannedSet {
  id: string;
  repetitions: number;
  loadKg: number;
}

export interface RoutineExercise {
  id: string;
  name: string;
  image?: string;
  restBetweenSetsSeconds: number;
  restAfterExerciseSeconds: number;
  sets: PlannedSet[];
}

export interface WorkoutRoutine {
  id: string;
  name: string;
  dayOfWeek: number;
  exercises: RoutineExercise[];
  updatedAt: number;
}

export interface LoggedSet {
  id: string;
  targetRepetitions: number;
  targetLoadKg: number;
  repetitions: number;
  loadKg: number;
  completed: boolean;
}

export interface SessionExercise {
  routineExerciseId: string;
  name: string;
  image?: string;
  restBetweenSetsSeconds: number;
  restAfterExerciseSeconds: number;
  sets: LoggedSet[];
}

export interface WorkoutSession {
  id: string;
  routineId: string;
  routineName: string;
  startedAt: number;
  finishedAt?: number;
  status: "active" | "completed" | "incomplete";
  exercises: SessionExercise[];
  currentExerciseIndex: number;
  currentSetIndex: number;
  restEndsAt?: number;
}
