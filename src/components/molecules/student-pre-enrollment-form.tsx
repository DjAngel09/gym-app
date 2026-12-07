"use client";

import PersonAddAltRounded from "@mui/icons-material/PersonAddAltRounded";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import { useState, type FormEvent } from "react";

export function StudentPreEnrollmentForm({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (email: string) => Promise<"pending" | "linked">;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const status = await onSubmit(email);
      setEmail("");
      setSuccess(
        status === "linked"
          ? "El alumno ya tenía cuenta y quedó vinculado. Puede iniciar sesión con Google."
          : "Correo registrado. Avísale al alumno por fuera de Forma que puede iniciar sesión con Google.",
      );
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "No se pudo registrar el correo.",
      );
    }
  };

  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={handleSubmit}
      sx={{ p: 2.5, border: 1, borderColor: "divider", borderRadius: 3 }}
    >
      <div>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Preparar acceso de alumno
        </Typography>
        <Typography variant="body2" color="text.secondary">
          No enviamos correos. Registra el correo de Google y avísale al alumno
          por fuera de Forma.
        </Typography>
      </div>
      {error && <Alert severity="error">{error}</Alert>}
      {success && <Alert severity="success">{success}</Alert>}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <TextField
          label="Correo de Google del alumno"
          type="email"
          required
          fullWidth
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button
          type="submit"
          variant="contained"
          startIcon={<PersonAddAltRounded />}
          disabled={pending}
          sx={{ flexShrink: 0 }}
        >
          Registrar correo
        </Button>
      </Stack>
    </Stack>
  );
}
