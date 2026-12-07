import { getFirebaseAdminDb } from "@/lib/firebase/admin";
import { connection } from "next/server";
import { apiErrorResponse, verifyRole } from "@/lib/server-auth";

export async function GET(request: Request) {
  await connection();
  try {
    const { token } = await verifyRole(request, "coach");
    const snapshot = await getFirebaseAdminDb()
      .collection("users")
      .where("role", "==", "student")
      .where("trainerId", "==", token.uid)
      .get();
    const students = snapshot.docs
      .map((item) => {
        const data = item.data();
        return {
          uid: item.id,
          email: data.email as string,
          displayName: data.displayName as string,
          photoURL: data.photoURL as string,
        };
      })
      .sort((left, right) =>
        left.displayName.localeCompare(right.displayName),
      );

    return Response.json({ students });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
