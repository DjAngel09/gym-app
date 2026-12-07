"use client";

import { Alert, Box, Button, CircularProgress, Stack } from "@mui/material";
import { useAuth } from "@/components/providers/auth-provider";
import { AdminPage } from "@/components/pages/admin-page";
import { CoachPage } from "@/components/pages/coach-page";
import { WorkoutPage } from "@/components/pages/workout-page";
import { SignInScreen } from "@/components/organisms/sign-in-screen";

export function RoleRouterPage() {
  const {
    user,
    profile,
    loading,
    configured,
    initializationError,
    signInWithGoogle,
    signOut,
  } = useAuth();

  if (loading) {
    return (
      <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        configured={configured}
        initializationError={initializationError}
        onSignIn={signInWithGoogle}
      />
    );
  }

  if (!profile) {
    return (
      <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", p: 2 }}>
        <Stack spacing={2} sx={{ width: "min(100%, 480px)" }}>
          <Alert severity="error">
            {initializationError ||
              "No se pudo cargar el perfil de esta cuenta."}
          </Alert>
          <Button variant="outlined" onClick={() => void signOut()}>
            Cerrar sesión
          </Button>
        </Stack>
      </Box>
    );
  }

  if (profile.role === "admin") return <AdminPage />;
  if (profile.role === "coach") return <CoachPage />;
  return <WorkoutPage readOnly={Boolean(profile.trainerId)} />;
}
