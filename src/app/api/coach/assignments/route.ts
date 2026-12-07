import { getFirebaseAdminDb } from "@/lib/firebase/admin";
import { connection } from "next/server";
import {
  ApiError,
  apiErrorResponse,
  readJson,
  verifyRole,
} from "@/lib/server-auth";

type AssignmentRequest = {
  studentUid?: unknown;
  routineId?: unknown;
};

type StoredExercise = {
  id: string;
  image?: string;
};

function assignmentId(coachUid: string, routineId: string) {
  return `${coachUid}_${routineId}`;
}

export async function GET(request: Request) {
  await connection();
  try {
    const { token } = await verifyRole(request, "coach");
    const url = new URL(request.url);
    const studentUid = url.searchParams.get("studentUid");
    if (!studentUid) throw new ApiError("Selecciona un alumno.", 400);

    const database = getFirebaseAdminDb();
    const student = await database.collection("users").doc(studentUid).get();
    if (
      student.data()?.role !== "student" ||
      student.data()?.trainerId !== token.uid
    ) {
      throw new ApiError("Ese alumno no está vinculado a tu cuenta.", 403);
    }

    const snapshot = await database
      .collection("users")
      .doc(studentUid)
      .collection("assignedRoutines")
      .where("coachUid", "==", token.uid)
      .get();
    return Response.json({
      assignments: snapshot.docs.map((item) => ({
        id: item.id,
        routineId: item.data().sourceRoutineId as string,
        name: item.data().name as string,
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { token } = await verifyRole(request, "coach");
    const body = (await readJson(request)) as AssignmentRequest;
    if (
      typeof body.studentUid !== "string" ||
      typeof body.routineId !== "string"
    ) {
      throw new ApiError("Selecciona un alumno y una rutina.", 400);
    }

    const database = getFirebaseAdminDb();
    const studentRef = database.collection("users").doc(body.studentUid);
    const student = await studentRef.get();
    if (
      student.data()?.role !== "student" ||
      student.data()?.trainerId !== token.uid
    ) {
      throw new ApiError("Ese alumno no está vinculado a tu cuenta.", 403);
    }

    const sourceRoutineRef = database
      .collection("users")
      .doc(token.uid)
      .collection("routines")
      .doc(body.routineId);
    const sourceRoutine = await sourceRoutineRef.get();
    if (!sourceRoutine.exists) {
      throw new ApiError("No se encontró esa rutina.", 404);
    }

    const routine = sourceRoutine.data() ?? {};
    const exercises = Array.isArray(routine.exercises)
      ? (routine.exercises as StoredExercise[])
      : [];
    const id = assignmentId(token.uid, body.routineId);
    const assignmentRef = studentRef.collection("assignedRoutines").doc(id);
    const existing = await assignmentRef.get();
    const previousImageIds = existing.exists
      ? ((existing.data()?.imageIds as string[] | undefined) ?? [])
      : [];

    const imageCopies = await Promise.all(
      exercises.map(async (exercise) => {
        if (!exercise.image) return { exercise, image: undefined };
        const sourceImage = await database
          .collection("users")
          .doc(token.uid)
          .collection("images")
          .doc(exercise.image)
          .get();
        const imageData = sourceImage.data()?.data;
        if (!sourceImage.exists || typeof imageData !== "string") {
          throw new ApiError(
            "No se encontró una imagen de la rutina que intentas asignar.",
            409,
          );
        }
        return {
          exercise,
          image: {
            id: `assigned_${id}_${exercise.id}`,
            data: imageData,
            exerciseId: exercise.id,
          },
        };
      }),
    );

    if (imageCopies.length > 499) {
      throw new ApiError("La rutina tiene demasiados ejercicios para asignarla.", 413);
    }
    const imageIds = imageCopies
      .map((item) => item.image?.id)
      .filter((imageId): imageId is string => Boolean(imageId));
    const assignedExercises = imageCopies.map(({ exercise, image }) => ({
      ...exercise,
      ...(image ? { image: image.id } : {}),
    }));

    const batch = database.batch();
    imageCopies.forEach(({ image }) => {
      if (!image) return;
      batch.set(studentRef.collection("images").doc(image.id), {
        data: image.data,
        owner: "assignedRoutine",
        ownerId: id,
        exerciseId: image.exerciseId,
      });
    });
    batch.set(assignmentRef, {
      ...routine,
      id,
      exercises: assignedExercises,
      imageIds,
      coachUid: token.uid,
      sourceRoutineId: body.routineId,
      assignedAt: Date.now(),
      managedByCoach: true,
    });
    await batch.commit();

    const staleImageIds = previousImageIds.filter(
      (imageId) => !imageIds.includes(imageId),
    );
    for (let offset = 0; offset < staleImageIds.length; offset += 450) {
      const cleanup = database.batch();
      staleImageIds.slice(offset, offset + 450).forEach((imageId) => {
        cleanup.delete(studentRef.collection("images").doc(imageId));
      });
      await cleanup.commit();
    }

    return Response.json(
      { assignment: { id, name: String(routine.name ?? "Rutina") } },
      { status: 201 },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { token } = await verifyRole(request, "coach");
    const body = (await readJson(request)) as AssignmentRequest;
    if (
      typeof body.studentUid !== "string" ||
      typeof body.routineId !== "string"
    ) {
      throw new ApiError("Selecciona un alumno y una rutina asignada.", 400);
    }

    const database = getFirebaseAdminDb();
    const studentRef = database.collection("users").doc(body.studentUid);
    const student = await studentRef.get();
    if (
      student.data()?.role !== "student" ||
      student.data()?.trainerId !== token.uid
    ) {
      throw new ApiError("Ese alumno no está vinculado a tu cuenta.", 403);
    }

    const assignmentRef = studentRef
      .collection("assignedRoutines")
      .doc(assignmentId(token.uid, body.routineId));
    const assignment = await assignmentRef.get();
    if (assignment.data()?.coachUid !== token.uid) {
      throw new ApiError("No se encontró esa rutina asignada.", 404);
    }

    const batch = database.batch();
    batch.delete(assignmentRef);
    const imageIds = (assignment.data()?.imageIds as string[] | undefined) ?? [];
    imageIds.forEach((imageId) => {
      batch.delete(studentRef.collection("images").doc(imageId));
    });
    await batch.commit();
    return Response.json({ removed: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
