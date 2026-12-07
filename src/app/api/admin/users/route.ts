import {
  FieldValue,
  type DocumentReference,
  type Firestore,
  type Query,
} from "firebase-admin/firestore";
import { connection } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase/admin";
import {
  ApiError,
  apiErrorResponse,
  readJson,
  verifyRole,
} from "@/lib/server-auth";

const PAGE_SIZE = 50;

type AdminUserRequest = {
  uid?: unknown;
};

type AssignedExercise = {
  id: string;
  image?: string;
};

export async function GET(request: Request) {
  await connection();
  try {
    await verifyRole(request, "admin");
    const database = getFirebaseAdminDb();
    const users = database.collection("users");
    const url = new URL(request.url);
    const search = url.searchParams.get("q")?.trim().toLocaleLowerCase("en-US");
    const cursor = url.searchParams.get("cursor");

    let usersQuery: Query = search
      ? users
          .where("emailLower", ">=", search)
          .where("emailLower", "<=", `${search}\uf8ff`)
          .orderBy("emailLower")
          .limit(PAGE_SIZE)
      : users.orderBy("createdAt", "desc").limit(PAGE_SIZE);

    if (cursor) {
      const cursorSnapshot = await users.doc(cursor).get();
      if (cursorSnapshot.exists) {
        usersQuery = usersQuery.startAfter(
          search ? cursorSnapshot.data()?.emailLower : cursorSnapshot,
        );
      }
    }

    const snapshot = await usersQuery.get();
    const userProfiles = snapshot.docs.map((item) => {
      const data = item.data();
      return {
        uid: item.id,
        email: typeof data.email === "string" ? data.email : "",
        displayName:
          typeof data.displayName === "string" ? data.displayName : "",
        photoURL: typeof data.photoURL === "string" ? data.photoURL : "",
        role: typeof data.role === "string" ? data.role : "student",
        trainerId: typeof data.trainerId === "string" ? data.trainerId : null,
        createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
      };
    });

    return Response.json({
      users: userProfiles,
      nextCursor:
        snapshot.docs.length === PAGE_SIZE
          ? snapshot.docs[snapshot.docs.length - 1].id
          : null,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await verifyRole(request, "admin");
    const body = (await readJson(request)) as AdminUserRequest;
    if (typeof body.uid !== "string" || !body.uid.trim()) {
      throw new ApiError("Selecciona una cuenta para promover.", 400);
    }

    const database = getFirebaseAdminDb();
    const profileRef = database.collection("users").doc(body.uid);
    await database.runTransaction(async (transaction) => {
      const profile = await transaction.get(profileRef);
      if (!profile.exists) throw new ApiError("No se encontró el usuario.", 404);
      const data = profile.data();
      if (data?.role !== "student") {
        throw new ApiError("Solo puedes promover cuentas de alumno.", 409);
      }
      if (typeof data.trainerId === "string") {
        throw new ApiError(
          "Desvincula primero al alumno de su entrenador.",
          409,
        );
      }
      transaction.update(profileRef, {
        role: "coach",
        updatedAt: Date.now(),
      });
    });

    return Response.json({ role: "coach" });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    await verifyRole(request, "admin");
    const body = (await readJson(request)) as AdminUserRequest;
    if (typeof body.uid !== "string" || !body.uid.trim()) {
      throw new ApiError("Selecciona un entrenador para quitar.", 400);
    }

    const database = getFirebaseAdminDb();
    const coachRef = database.collection("users").doc(body.uid);
    const coachSnapshot = await coachRef.get();
    if (!coachSnapshot.exists || coachSnapshot.data()?.role !== "coach") {
      throw new ApiError("No se encontró ese entrenador.", 404);
    }

    const studentsSnapshot = await database
      .collection("users")
      .where("role", "==", "student")
      .where("trainerId", "==", body.uid)
      .get();

    for (const studentSnapshot of studentsSnapshot.docs) {
      await releaseAssignments(database, body.uid, studentSnapshot.ref);
    }

    for (
      let offset = 0;
      offset < studentsSnapshot.docs.length;
      offset += 450
    ) {
      const batch = database.batch();
      studentsSnapshot.docs.slice(offset, offset + 450).forEach((student) => {
        batch.update(student.ref, {
          trainerId: FieldValue.delete(),
          updatedAt: Date.now(),
        });
      });
      await batch.commit();
    }

    const pendingEnrollments = await database
      .collection("studentPreEnrollments")
      .where("coachUid", "==", body.uid)
      .get();
    for (let offset = 0; offset < pendingEnrollments.docs.length; offset += 450) {
      const batch = database.batch();
      pendingEnrollments.docs.slice(offset, offset + 450).forEach((item) => {
        batch.delete(item.ref);
      });
      await batch.commit();
    }

    await coachRef.update({
      role: "student",
      updatedAt: Date.now(),
    });

    return Response.json({
      removed: true,
      unlinkedStudents: studentsSnapshot.docs.length,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

async function releaseAssignments(
  database: Firestore,
  coachUid: string,
  studentRef: DocumentReference,
) {
  const assignments = await studentRef
    .collection("assignedRoutines")
    .where("coachUid", "==", coachUid)
    .get();

  for (const assignment of assignments.docs) {
    const data = assignment.data();
    const assignmentId = assignment.id;
    const routineId = `released_${assignmentId}`;
    const personalRoutineRef = studentRef.collection("routines").doc(routineId);
    const exercises = Array.isArray(data.exercises)
      ? (data.exercises as AssignedExercise[])
      : [];
    const imageCopies = await Promise.all(
      exercises.map(async (exercise) => {
        if (!exercise.image) return { exercise, image: undefined };
        const source = await studentRef
          .collection("images")
          .doc(exercise.image)
          .get();
        const imageData = source.data()?.data;
        if (!source.exists || typeof imageData !== "string") {
          throw new ApiError(
            "No se pudo conservar una imagen asignada. No se quitó el entrenador.",
            409,
          );
        }
        return {
          exercise,
          image: {
            id: `routine_${routineId}_${exercise.id}`,
            data: imageData,
          },
        };
      }),
    );

    const personalExercises = imageCopies.map(({ exercise, image }) => ({
      ...exercise,
      ...(image ? { image: image.id } : {}),
    }));
    const routineData = { ...data };
    delete routineData.coachUid;
    delete routineData.sourceRoutineId;
    delete routineData.assignedAt;
    delete routineData.managedByCoach;
    delete routineData.imageIds;
    const personalRoutine = {
      ...routineData,
      id: routineId,
      exercises: personalExercises,
      updatedAt: Date.now(),
    };

    const existingPersonalRoutine = await personalRoutineRef.get();
    const batch = database.batch();
    if (!existingPersonalRoutine.exists) {
      imageCopies.forEach(({ exercise, image }) => {
        if (!image) return;
        batch.set(studentRef.collection("images").doc(image.id), {
          data: image.data,
          owner: "routine",
          ownerId: routineId,
          exerciseId: exercise.id,
        });
      });
      batch.set(personalRoutineRef, personalRoutine);
    }
    await batch.commit();

    const cleanup = database.batch();
    cleanup.delete(assignment.ref);
    for (const imageId of (data.imageIds as string[] | undefined) ?? []) {
      cleanup.delete(studentRef.collection("images").doc(imageId));
    }
    await cleanup.commit();
  }
}
