"use client";

import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { doc, onSnapshot } from "firebase/firestore";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  getFirebaseAuth,
  getFirebaseFirestore,
  isFirebaseConfigured,
} from "@/lib/firebase/client";
import type { UserProfile } from "@/lib/user-profile";

type AuthContextValue = {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  configured: boolean;
  initializationError: string;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [initializationError, setInitializationError] = useState("");

  useEffect(() => {
    if (!isFirebaseConfigured) return;

    let active = true;
    let unsubscribe: (() => void) | undefined;
    let profileUnsubscribe: (() => void) | undefined;

    Promise.resolve()
      .then(() => getFirebaseAuth())
      .then((auth) => {
        if (!active) return;
        getRedirectResult(auth).catch((error: unknown) => {
          if (!active) return;
          setInitializationError(
            error instanceof Error
              ? error.message
              : "No se pudo completar el acceso con Google.",
          );
        });
        unsubscribe = onAuthStateChanged(
          auth,
          async (nextUser) => {
            setUser(nextUser);
            profileUnsubscribe?.();
            profileUnsubscribe = undefined;
            if (!nextUser) {
              setProfile(null);
              setAuthResolved(true);
              setInitializationError("");
              return;
            }

            setAuthResolved(false);
            try {
              const idToken = await nextUser.getIdToken();
              const response = await fetch("/api/account/bootstrap", {
                method: "POST",
                headers: { Authorization: `Bearer ${idToken}` },
              });
              const result: unknown = await response.json();
              if (!response.ok) {
                const message =
                  typeof result === "object" &&
                  result !== null &&
                  "error" in result &&
                  typeof result.error === "string"
                    ? result.error
                    : "No se pudo cargar el perfil.";
                throw new Error(message);
              }
              if (
                typeof result !== "object" ||
                result === null ||
                !("profile" in result)
              ) {
                throw new Error("La respuesta de perfil no es válida.");
              }
              setProfile(result.profile as UserProfile);
              profileUnsubscribe = onSnapshot(
                doc(getFirebaseFirestore(), "users", nextUser.uid),
                (profileSnapshot) => {
                  if (!active) return;
                  if (!profileSnapshot.exists()) {
                    setProfile(null);
                    return;
                  }
                  const data = profileSnapshot.data();
                  if (
                    data.role !== "student" &&
                    data.role !== "coach" &&
                    data.role !== "admin"
                  ) {
                    setProfile(null);
                    setInitializationError(
                      "El rol de esta cuenta no es válido.",
                    );
                    return;
                  }
                  setProfile({
                    uid: nextUser.uid,
                    email: typeof data.email === "string" ? data.email : "",
                    emailLower:
                      typeof data.emailLower === "string"
                        ? data.emailLower
                        : "",
                    displayName:
                      typeof data.displayName === "string"
                        ? data.displayName
                        : "",
                    photoURL:
                      typeof data.photoURL === "string" ? data.photoURL : "",
                    role: data.role,
                    ...(typeof data.trainerId === "string"
                      ? { trainerId: data.trainerId }
                      : {}),
                    createdAt:
                      typeof data.createdAt === "number" ? data.createdAt : 0,
                    updatedAt:
                      typeof data.updatedAt === "number" ? data.updatedAt : 0,
                  });
                },
                (error: unknown) => {
                  if (!active) return;
                  setInitializationError(
                    error instanceof Error
                      ? error.message
                      : "No se pudo actualizar el perfil.",
                  );
                },
              );
              setInitializationError("");
            } catch (error) {
              setProfile(null);
              setInitializationError(
                error instanceof Error
                  ? error.message
                  : "No se pudo comprobar el perfil de tu cuenta.",
              );
            } finally {
              setAuthResolved(true);
            }
          },
          (error: unknown) => {
            setInitializationError(
              error instanceof Error
                ? error.message
                : "No se pudo comprobar la sesión de Firebase.",
            );
            setAuthResolved(true);
          },
        );
      })
      .catch((error: unknown) => {
        if (!active) return;
        setInitializationError(
          error instanceof Error
            ? error.message
            : "No se pudo inicializar Firebase Authentication.",
        );
        setAuthResolved(true);
      });

    return () => {
      active = false;
      unsubscribe?.();
      profileUnsubscribe?.();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      if (
        error instanceof FirebaseError &&
        [
          "auth/popup-blocked",
          "auth/operation-not-supported-in-this-environment",
        ].includes(error.code)
      ) {
        await signInWithRedirect(auth, provider);
        return;
      }
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(getFirebaseAuth());
  }, []);

  const value = useMemo(
    () => ({
      user,
      profile,
      loading: isFirebaseConfigured && !authResolved,
      configured: isFirebaseConfigured,
      initializationError,
      signInWithGoogle,
      signOut,
    }),
    [user, profile, authResolved, initializationError, signInWithGoogle, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth debe usarse dentro de AuthProvider.");
  }
  return value;
}
