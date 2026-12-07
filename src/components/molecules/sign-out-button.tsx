"use client";

import LogoutRounded from "@mui/icons-material/LogoutRounded";
import { Alert, Button, Snackbar } from "@mui/material";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";

export function SignOutButton() {
  const { signOut } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const handleSignOut = async () => {
    setPending(true);
    setError("");
    try {
      await signOut();
    } catch (signOutError) {
      setError(
        signOutError instanceof Error
          ? signOutError.message
          : "No se pudo cerrar sesión.",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Button
        size="small"
        color="inherit"
        startIcon={<LogoutRounded />}
        disabled={pending}
        onClick={handleSignOut}
        sx={{ flexShrink: 0, minWidth: 0 }}
      >
        {pending ? "Saliendo" : "Salir"}
      </Button>
      <Snackbar
        open={Boolean(error)}
        autoHideDuration={6000}
        onClose={() => setError("")}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert severity="error" onClose={() => setError("")}>
          {error}
        </Alert>
      </Snackbar>
    </>
  );
}
