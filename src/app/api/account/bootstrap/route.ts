import { getFirebaseAdminDb } from "@/lib/firebase/admin";
import {
  ApiError,
  apiErrorResponse,
  requireVerifiedEmail,
  verifyRequest,
} from "@/lib/server-auth";
import type { UserRole } from "@/lib/user-profile";
import { normalizeEmail, studentEnrollmentId } from "@/lib/student-enrollment";

export async function POST(request: Request) {
  try {
    const token = await verifyRequest(request);
    requireVerifiedEmail(token);

    const email = token.email.trim();
    const emailLower = normalizeEmail(email);
    const database = getFirebaseAdminDb();
    const profileRef = database.collection("users").doc(token.uid);
    const enrollmentRef = database
      .collection("studentPreEnrollments")
      .doc(studentEnrollmentId(emailLower));
    const profile = await database.runTransaction(async (transaction) => {
      const [profileSnapshot, enrollmentSnapshot] = await Promise.all([
        transaction.get(profileRef),
        transaction.get(enrollmentRef),
      ]);
      const existing = profileSnapshot.data();
      const role = (existing?.role ?? "student") as UserRole;

      if (!["student", "coach", "admin"].includes(role)) {
        throw new ApiError("El perfil tiene un rol no válido.", 409);
      }

      let trainerId =
        typeof existing?.trainerId === "string" ? existing.trainerId : undefined;
      const enrollment = enrollmentSnapshot.data();
      let coachSnapshot;

      if (
        role === "student" &&
        enrollment?.emailLower === emailLower &&
        enrollment.status === "pending" &&
        (!trainerId || trainerId === enrollment.coachUid)
      ) {
        const coachRef = database.collection("users").doc(enrollment.coachUid);
        coachSnapshot = await transaction.get(coachRef);
      }

      if (coachSnapshot && enrollment) {
        if (coachSnapshot.data()?.role === "coach") {
          trainerId = enrollment.coachUid as string;
          transaction.update(enrollmentRef, {
            status: "linked",
            linkedUid: token.uid,
            linkedAt: Date.now(),
          });
        }
      }

      const profileData = {
        uid: token.uid,
        email,
        emailLower,
        displayName: token.name ?? "",
        photoURL: token.picture ?? "",
        role,
        ...(trainerId ? { trainerId } : {}),
        createdAt:
          typeof existing?.createdAt === "number"
            ? existing.createdAt
            : Date.now(),
        updatedAt: Date.now(),
      };
      transaction.set(profileRef, profileData);
      return profileData;
    });

    return Response.json({ profile });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
