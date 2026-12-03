"use client";

import GoogleIcon from "@mui/icons-material/Google";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { FirebaseError } from "firebase/app";
import { useState } from "react";
import { AppIcon } from "@/components/atoms/app-icon";

function getSignInErrorMessage(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/popup-closed-by-user":
        return "Se cerró la ventana de Google antes de completar el acceso.";
      case "auth/popup-blocked":
      case "auth/operation-not-supported-in-this-environment":
        return "El navegador bloqueó la ventana de acceso. Permite ventanas emergentes e inténtalo de nuevo.";
      case "auth/unauthorized-domain":
        return "Este dominio no está autorizado en Firebase Authentication.";
      case "auth/operation-not-allowed":
        return "El acceso con Google no está habilitado en Firebase Authentication.";
      default:
        return `No se pudo iniciar sesión con Google (${error.code}).`;
    }
  }

  return error instanceof Error
    ? error.message
    : "No se pudo iniciar sesión con Google.";
}

export function SignInScreen({
  configured,
  initializationError,
  onSignIn,
}: {
  configured: boolean;
  initializationError: string;
  onSignIn: () => Promise<void>;
}) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");

  const handleSignIn = async () => {
    setSigningIn(true);
    setError("");
    try {
      await onSignIn();
    } catch (signInError) {
      setError(getSignInErrorMessage(signInError));
      setSigningIn(false);
    }
  };

  return (
    <Box
      component="main"
      sx={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        p: 2,
      }}
    >
      <Paper
        sx={{
          width: "min(100%, 430px)",
          p: { xs: 3, sm: 4 },
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 4,
        }}
      >
        <Stack spacing={2.5} sx={{ alignItems: "flex-start" }}>
          <Box
            sx={{
              width: 48,
              height: 48,
              display: "grid",
              placeItems: "center",
              borderRadius: 3,
              bgcolor: "primary.main",
            }}
          >
            <AppIcon name="dumbbell" size={25} />
          </Box>
          <Box>
            <Typography variant="overline" color="text.secondary">
              ENTRENAMIENTO PERSONAL
            </Typography>
            <Typography component="h1" variant="h4" sx={{ fontWeight: 800 }}>
              Bienvenido a Forma
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              Inicia sesión para guardar tus rutinas y progreso en tu cuenta.
            </Typography>
          </Box>
          {initializationError && (
            <Alert severity="error" sx={{ width: "100%" }}>
              {initializationError}
            </Alert>
          )}
          {error && (
            <Alert severity="error" sx={{ width: "100%" }}>
              {error}
            </Alert>
          )}
          {!configured && (
            <Alert severity="warning" sx={{ width: "100%" }}>
              Firebase aún no está configurado. Completa las variables de
              entorno indicadas en el archivo README.
            </Alert>
          )}
          <Button
            variant="contained"
            color="primary"
            size="large"
            fullWidth
            startIcon={
              signingIn ? (
                <CircularProgress color="inherit" size={18} />
              ) : (
                <GoogleIcon />
              )
            }
            disabled={!configured || signingIn}
            onClick={handleSignIn}
          >
            {signingIn ? "Conectando..." : "Continuar con Google"}
          </Button>
          <Typography variant="caption" color="text.secondary">
            Tus datos se guardan de forma privada en tu cuenta de Firebase.
          </Typography>
        </Stack>
      </Paper>
    </Box>
  );
}
