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
  isFirebaseConfigured,
} from "@/lib/firebase/client";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  configured: boolean;
  initializationError: string;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [initializationError, setInitializationError] = useState("");

  useEffect(() => {
    if (!isFirebaseConfigured) return;

    let active = true;
    let unsubscribe: (() => void) | undefined;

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
          (nextUser) => {
            setUser(nextUser);
            setAuthResolved(true);
            setInitializationError("");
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
      loading: isFirebaseConfigured && !authResolved,
      configured: isFirebaseConfigured,
      initializationError,
      signInWithGoogle,
      signOut,
    }),
    [user, authResolved, initializationError, signInWithGoogle, signOut],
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
