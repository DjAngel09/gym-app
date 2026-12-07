"use client";

import LogoutRounded from "@mui/icons-material/LogoutRounded";
import FitnessCenterRounded from "@mui/icons-material/FitnessCenterRounded";
import {
  AppBar,
  Alert,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Container,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";
import { useState, type ReactNode } from "react";
import { RoleChip } from "@/components/atoms/role-chip";
import { useAuth } from "@/components/providers/auth-provider";
import type { UserProfile } from "@/lib/user-profile";

export function RoleWorkspaceTemplate({
  profile,
  children,
}: {
  profile: UserProfile;
  children: ReactNode;
}) {
  const { signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOut();
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : "No se pudo cerrar sesión.",
      );
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar
        position="static"
        color="transparent"
        elevation={0}
        sx={{ borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}
      >
        <Toolbar sx={{ gap: 2 }}>
          <Avatar sx={{ bgcolor: "primary.main", color: "text.primary" }}>
            <FitnessCenterRounded />
          </Avatar>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h6" sx={{ fontWeight: 800 }}>
              Forma
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {profile.displayName || profile.email}
            </Typography>
          </Box>
          <RoleChip role={profile.role} />
          <Button
            color="inherit"
            startIcon={
              signingOut ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <LogoutRounded />
              )
            }
            disabled={signingOut}
            onClick={handleSignOut}
          >
            Cerrar sesión
          </Button>
        </Toolbar>
      </AppBar>
      <Container maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
        {signOutError && <Alert severity="error">{signOutError}</Alert>}
        <Stack spacing={3}>{children}</Stack>
      </Container>
    </Box>
  );
}
