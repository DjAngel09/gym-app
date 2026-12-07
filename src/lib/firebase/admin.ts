import "server-only";

import {
  cert,
  getApps,
  initializeApp,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const ADMIN_APP_NAME = "forma-admin";

export class FirebaseAdminConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FirebaseAdminConfigurationError";
  }
}

function getServiceAccount(): ServiceAccount {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawServiceAccount) {
    throw new FirebaseAdminConfigurationError(
      "Falta FIREBASE_SERVICE_ACCOUNT. Añádela a .env.local para desarrollo o a las variables del servidor en Vercel y reinicia la aplicación.",
    );
  }

  let parsedServiceAccount: unknown;
  try {
    parsedServiceAccount = JSON.parse(rawServiceAccount);
  } catch {
    throw new FirebaseAdminConfigurationError(
      "FIREBASE_SERVICE_ACCOUNT debe contener el JSON válido de una cuenta de servicio.",
    );
  }

  if (
    typeof parsedServiceAccount !== "object" ||
    parsedServiceAccount === null
  ) {
    throw new FirebaseAdminConfigurationError(
      "FIREBASE_SERVICE_ACCOUNT debe contener el JSON válido de una cuenta de servicio.",
    );
  }

  const credentials = parsedServiceAccount as Record<string, unknown>;
  const serviceAccount: ServiceAccount = {
    projectId:
      typeof credentials.projectId === "string"
        ? credentials.projectId
        : typeof credentials.project_id === "string"
          ? credentials.project_id
          : undefined,
    clientEmail:
      typeof credentials.clientEmail === "string"
        ? credentials.clientEmail
        : typeof credentials.client_email === "string"
          ? credentials.client_email
          : undefined,
    privateKey:
      typeof credentials.privateKey === "string"
        ? credentials.privateKey
        : typeof credentials.private_key === "string"
          ? credentials.private_key
          : undefined,
  };

  if (
    !serviceAccount.projectId ||
    !serviceAccount.clientEmail ||
    !serviceAccount.privateKey
  ) {
    throw new FirebaseAdminConfigurationError(
      "FIREBASE_SERVICE_ACCOUNT no incluye los campos requeridos de una cuenta de servicio.",
    );
  }

  const clientProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (clientProjectId && clientProjectId !== serviceAccount.projectId) {
    throw new FirebaseAdminConfigurationError(
      "FIREBASE_SERVICE_ACCOUNT pertenece a un proyecto distinto al configurado en NEXT_PUBLIC_FIREBASE_PROJECT_ID.",
    );
  }

  return serviceAccount;
}

export function getFirebaseAdminApp() {
  const existingApp = getApps().find((app) => app.name === ADMIN_APP_NAME);
  if (existingApp) return existingApp;

  try {
    return initializeApp(
      {
        credential: cert(getServiceAccount()),
        projectId:
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "gym-app-3941f",
      },
      ADMIN_APP_NAME,
    );
  } catch (error) {
    if (error instanceof FirebaseAdminConfigurationError) throw error;
    throw new FirebaseAdminConfigurationError(
      "No se pudo inicializar Firebase Admin. Verifica FIREBASE_SERVICE_ACCOUNT en la configuración del servidor.",
    );
  }
}

export function getFirebaseAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}

export function getFirebaseAdminDb() {
  return getFirestore(getFirebaseAdminApp());
}
