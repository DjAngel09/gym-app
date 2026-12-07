import { getFirebaseAdminDb } from "@/lib/firebase/admin";
import { connection } from "next/server";
import {
  ApiError,
  apiErrorResponse,
  readJson,
  requireVerifiedEmail,
  verifyRole,
} from "@/lib/server-auth";
import { normalizeEmail, studentEnrollmentId } from "@/lib/student-enrollment";

type EnrollmentRequest = {
  email?: unknown;
};

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function GET(request: Request) {
  await connection();
  try {
    const { token } = await verifyRole(request, "coach");
    const snapshot = await getFirebaseAdminDb()
      .collection("studentPreEnrollments")
      .where("coachUid", "==", token.uid)
      .where("status", "==", "pending")
      .get();

    return Response.json({
      preEnrollments: snapshot.docs
        .map((item) => ({
          id: item.id,
          email: item.data().email as string,
          createdAt: item.data().createdAt as number,
        }))
        .sort((left, right) => right.createdAt - left.createdAt),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { token } = await verifyRole(request, "coach");
    requireVerifiedEmail(token);
    const body = (await readJson(request)) as EnrollmentRequest;
    if (typeof body.email !== "string") {
      throw new ApiError("Escribe el correo del alumno.", 400);
    }

    const email = body.email.trim();
    const emailLower = normalizeEmail(email);
    if (!isValidEmail(emailLower)) {
      throw new ApiError("Escribe un correo válido.", 400);
    }

    const database = getFirebaseAdminDb();
    const enrollmentRef = database
      .collection("studentPreEnrollments")
      .doc(studentEnrollmentId(emailLower));
    const matchingProfiles = await database
      .collection("users")
      .where("emailLower", "==", emailLower)
      .limit(1)
      .get();
    const studentRef = matchingProfiles.empty
      ? undefined
      : matchingProfiles.docs[0].ref;

    const enrollment = await database.runTransaction(async (transaction) => {
      const [existingEnrollment, student] = await Promise.all([
        transaction.get(enrollmentRef),
        studentRef ? transaction.get(studentRef) : Promise.resolve(undefined),
      ]);
      const existing = existingEnrollment.data();
      if (
        existing?.status === "pending" &&
        existing.coachUid !== token.uid
      ) {
        throw new ApiError(
          "Ese correo ya tiene una preinscripción pendiente con otro entrenador.",
          409,
        );
      }

      const studentData = student?.data();
      if (
        studentData &&
        (studentData.role !== "student" ||
          (studentData.trainerId && studentData.trainerId !== token.uid))
      ) {
        throw new ApiError(
          "Ese usuario ya tiene otro rol o está asignado a otro entrenador.",
          409,
        );
      }

      const linked = Boolean(studentData);
      const enrollmentData = {
        email,
        emailLower,
        coachUid: token.uid,
        createdBy: token.uid,
        createdAt: existing?.createdAt ?? Date.now(),
        status: linked ? "linked" : "pending",
        ...(linked ? { linkedUid: student?.id, linkedAt: Date.now() } : {}),
      };

      if (linked && studentRef) {
        transaction.update(studentRef, {
          trainerId: token.uid,
          updatedAt: Date.now(),
        });
      }
      transaction.set(enrollmentRef, enrollmentData);
      return enrollmentData;
    });

    return Response.json(
      {
        preEnrollment: {
          email: enrollment.email,
          status: enrollment.status,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
