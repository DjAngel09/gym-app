import "server-only";

import type { DecodedIdToken } from "firebase-admin/auth";
import {
  FirebaseAdminConfigurationError,
  getFirebaseAdminAuth,
  getFirebaseAdminDb,
} from "@/lib/firebase/admin";
import type { UserRole } from "@/lib/user-profile";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function apiErrorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  console.error("Error en endpoint de administración de Forma.", error);
  return Response.json(
    { error: "Ocurrió un error interno. Inténtalo de nuevo." },
    { status: 500 },
  );
}

export async function verifyRequest(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new ApiError("Inicia sesión para continuar.", 401);

  let adminAuth: ReturnType<typeof getFirebaseAdminAuth>;
  try {
    adminAuth = getFirebaseAdminAuth();
  } catch (error) {
    if (error instanceof FirebaseAdminConfigurationError) {
      throw new ApiError(error.message, 503);
    }
    throw error;
  }

  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token, true);
  } catch (error) {
    if (error instanceof FirebaseAdminConfigurationError) {
      throw new ApiError(error.message, 503);
    }
    throw new ApiError("Tu sesión no es válida. Vuelve a iniciar sesión.", 401);
  }

  return decodedToken;
}

export async function verifyRole(request: Request, role: UserRole) {
  const token = await verifyRequest(request);
  const profile = await getFirebaseAdminDb()
    .collection("users")
    .doc(token.uid)
    .get();

  if (!profile.exists || profile.data()?.role !== role) {
    throw new ApiError("No tienes permiso para realizar esta acción.", 403);
  }

  return { token, profile: profile.data() ?? {} };
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError("El cuerpo de la solicitud no es JSON válido.", 400);
  }
}

export function requireVerifiedEmail(
  token: DecodedIdToken,
): asserts token is DecodedIdToken & { email: string; email_verified: true } {
  if (!token.email || token.email_verified !== true) {
    throw new ApiError(
      "Inicia sesión con una cuenta de Google que tenga el correo verificado.",
      403,
    );
  }
}
