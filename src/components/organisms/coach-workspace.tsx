"use client";

import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import FitnessCenterRounded from "@mui/icons-material/FitnessCenterRounded";
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded";
import {
  Alert,
  Avatar,
  Button,
  CircularProgress,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { StudentPreEnrollmentForm } from "@/components/molecules/student-pre-enrollment-form";
import { useAuth } from "@/components/providers/auth-provider";
import { authenticatedApiRequest } from "@/lib/api-client";
import {
  getRoutineSummaries,
  type WorkoutRoutineSummary,
} from "@/lib/firestore-db";

type CoachStudent = {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
};

type PendingEnrollment = {
  id: string;
  email: string;
  createdAt: number;
};

type CoachAssignment = {
  id: string;
  routineId: string;
  name: string;
};

export function CoachWorkspace() {
  const { user } = useAuth();
  const [students, setStudents] = useState<CoachStudent[]>([]);
  const [preEnrollments, setPreEnrollments] = useState<PendingEnrollment[]>([]);
  const [routines, setRoutines] = useState<WorkoutRoutineSummary[]>([]);
  const [assignments, setAssignments] = useState<CoachAssignment[]>([]);
  const [assignmentStudentId, setAssignmentStudentId] = useState("");
  const [selectedStudent, setSelectedStudent] = useState("");
  const [selectedRoutine, setSelectedRoutine] = useState("");
  const [loading, setLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    try {
      const [studentResult, enrollmentResult, savedRoutines] =
        await Promise.all([
          authenticatedApiRequest<{ students: CoachStudent[] }>(
            user,
            "/api/coach/students",
          ),
          authenticatedApiRequest<{
            preEnrollments: PendingEnrollment[];
          }>(user, "/api/coach/pre-enrollments"),
          getRoutineSummaries(user.uid),
        ]);
      setStudents(studentResult.students);
      setPreEnrollments(enrollmentResult.preEnrollments);
      setRoutines(savedRoutines);
      setSelectedRoutine((current) =>
        savedRoutines.some((routine) => routine.id === current)
          ? current
          : (savedRoutines[0]?.id ?? ""),
      );
      setError("");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "No se pudo cargar el espacio del entrenador.",
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void Promise.resolve().then(loadWorkspace);
  }, [loadWorkspace]);

  useEffect(() => {
    if (!user || !selectedStudent) return;

    let active = true;
    authenticatedApiRequest<{ assignments: CoachAssignment[] }>(
      user,
      `/api/coach/assignments?studentUid=${encodeURIComponent(selectedStudent)}`,
    )
      .then((result) => {
      if (active) {
        setAssignments(result.assignments);
        setAssignmentStudentId(selectedStudent);
        setError("");
      }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setAssignments([]);
        setAssignmentStudentId(selectedStudent);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "No se pudieron cargar las rutinas asignadas.",
        );
      });

    return () => {
      active = false;
    };
  }, [selectedStudent, user]);

  const preEnrollStudent = async (
    email: string,
  ): Promise<"pending" | "linked"> => {
    if (!user) throw new Error("Inicia sesión para registrar al alumno.");
    setPendingAction(true);
    try {
      const result = await authenticatedApiRequest<{
        preEnrollment: { status: "pending" | "linked" };
      }>(user, "/api/coach/pre-enrollments", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      await loadWorkspace();
      return result.preEnrollment.status;
    } finally {
      setPendingAction(false);
    }
  };

  const assignRoutine = async () => {
    if (!user || !selectedStudent || !selectedRoutine) return;
    setPendingAction(true);
    setError("");
    setNotice("");
    try {
      await authenticatedApiRequest(user, "/api/coach/assignments", {
        method: "POST",
        body: JSON.stringify({
          studentUid: selectedStudent,
          routineId: selectedRoutine,
        }),
      });
      const routine = routines.find((item) => item.id === selectedRoutine);
      setNotice(
        routine
          ? `“${routine.name}” quedó asignada al alumno.`
          : "Rutina asignada al alumno.",
      );
      const result = await authenticatedApiRequest<{
        assignments: CoachAssignment[];
      }>(
        user,
        `/api/coach/assignments?studentUid=${encodeURIComponent(selectedStudent)}`,
      );
      setAssignments(result.assignments);
      setAssignmentStudentId(selectedStudent);
    } catch (assignError) {
      setError(
        assignError instanceof Error
          ? assignError.message
          : "No se pudo asignar la rutina.",
      );
    } finally {
      setPendingAction(false);
    }
  };

  const removeAssignment = async (assignment: CoachAssignment) => {
    if (!user || !selectedStudent) return;
    setPendingAction(true);
    setError("");
    try {
      await authenticatedApiRequest(user, "/api/coach/assignments", {
        method: "DELETE",
        body: JSON.stringify({
          studentUid: selectedStudent,
          routineId: assignment.routineId,
        }),
      });
      setAssignments((current) =>
        current.filter((item) => item.id !== assignment.id),
      );
      setNotice(`Se quitó “${assignment.name}” de las rutinas del alumno.`);
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "No se pudo quitar la rutina.",
      );
    } finally {
      setPendingAction(false);
    }
  };

  if (loading) {
    return (
      <Stack sx={{ alignItems: "center", py: 8 }}>
        <CircularProgress />
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <div>
        <Typography variant="overline" color="text.secondary">
          ESPACIO DE ENTRENADOR
        </Typography>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
          Alumnos y rutinas
        </Typography>
        <Typography color="text.secondary">
          Registra correos antes de que tus alumnos inicien sesión y organiza
          sus rutinas.
        </Typography>
      </div>
      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}

      <StudentPreEnrollmentForm
        pending={pendingAction}
        onSubmit={preEnrollStudent}
      />

      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <Paper
          variant="outlined"
          sx={{ flex: 1, p: 2.5, borderRadius: 3, minWidth: 0 }}
        >
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <PersonOutlineRounded color="action" />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Mis alumnos ({students.length})
              </Typography>
            </Stack>
            {students.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                Todavía no hay alumnos vinculados. Registra un correo arriba.
              </Typography>
            ) : (
              <Stack divider={<Divider flexItem />} spacing={1}>
                {students.map((student) => (
                  <Button
                    key={student.uid}
                    color="inherit"
                    onClick={() => setSelectedStudent(student.uid)}
                    sx={{
                      justifyContent: "flex-start",
                      gap: 1.5,
                      p: 1,
                      borderRadius: 2,
                      bgcolor:
                        selectedStudent === student.uid
                          ? "action.selected"
                          : undefined,
                    }}
                  >
                    <Avatar src={student.photoURL || undefined} sx={{ width: 36, height: 36 }}>
                      {(student.displayName || student.email)
                        .slice(0, 1)
                        .toUpperCase()}
                    </Avatar>
                    <Stack sx={{ alignItems: "flex-start", minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700 }} noWrap>
                        {student.displayName || "Alumno"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {student.email}
                      </Typography>
                    </Stack>
                  </Button>
                ))}
              </Stack>
            )}
          </Stack>
        </Paper>

        <Paper
          variant="outlined"
          sx={{ flex: 1, p: 2.5, borderRadius: 3, minWidth: 0 }}
        >
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <FitnessCenterRounded color="action" />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Asignar rutina
              </Typography>
            </Stack>
            <FormControl fullWidth disabled={!students.length || !routines.length}>
              <InputLabel id="coach-student-label">Alumno</InputLabel>
              <Select
                labelId="coach-student-label"
                label="Alumno"
                value={selectedStudent}
                onChange={(event) => setSelectedStudent(event.target.value)}
              >
                {students.map((student) => (
                  <MenuItem key={student.uid} value={student.uid}>
                    {student.displayName || student.email}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth disabled={!students.length || !routines.length}>
              <InputLabel id="coach-routine-label">Rutina propia</InputLabel>
              <Select
                labelId="coach-routine-label"
                label="Rutina propia"
                value={selectedRoutine}
                onChange={(event) => setSelectedRoutine(event.target.value)}
              >
                {routines.map((routine) => (
                  <MenuItem key={routine.id} value={routine.id}>
                    {routine.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button
              variant="contained"
              disabled={
                pendingAction ||
                !selectedStudent ||
                !selectedRoutine ||
                !students.length ||
                !routines.length
              }
              onClick={assignRoutine}
            >
              Asignar rutina
            </Button>
            {!routines.length && (
              <Alert severity="info">
                Crea primero tus rutinas desde “Mis rutinas”.
              </Alert>
            )}
            {selectedStudent && (
              <>
                <Divider />
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  Rutinas asignadas
                </Typography>
                {assignmentStudentId !== selectedStudent ? (
                  <CircularProgress size={24} />
                ) : assignments.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    Este alumno aún no tiene rutinas asignadas.
                  </Typography>
                ) : (
                  assignments.map((assignment) => (
                    <Stack
                      key={assignment.id}
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: "center" }}
                    >
                      <Typography sx={{ flexGrow: 1 }}>
                        {assignment.name}
                      </Typography>
                      <Button
                        color="error"
                        size="small"
                        startIcon={<DeleteOutlineRounded />}
                        disabled={pendingAction}
                        onClick={() => removeAssignment(assignment)}
                      >
                        Quitar
                      </Button>
                    </Stack>
                  ))
                )}
              </>
            )}
          </Stack>
        </Paper>
      </Stack>

      {preEnrollments.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
          <Typography
            variant="h6"
            sx={{ fontWeight: 700, mb: 1.5 }}
          >
            Correos pendientes de acceso ({preEnrollments.length})
          </Typography>
          <Stack spacing={1}>
            {preEnrollments.map((enrollment) => (
              <Typography key={enrollment.id} variant="body2">
                {enrollment.email}
              </Typography>
            ))}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
