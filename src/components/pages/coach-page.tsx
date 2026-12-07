"use client";

import { Button, Stack } from "@mui/material";
import { useState } from "react";
import { CoachWorkspace } from "@/components/organisms/coach-workspace";
import { WorkoutPage } from "@/components/pages/workout-page";
import { RoleWorkspaceTemplate } from "@/components/templates/role-workspace-template";
import { useAuth } from "@/components/providers/auth-provider";

type CoachView = "students" | "routines";

export function CoachPage() {
  const { profile } = useAuth();
  const [view, setView] = useState<CoachView>("students");
  if (!profile || profile.role !== "coach") return null;

  if (view === "routines") {
    return (
      <WorkoutPage
        onExit={() => setView("students")}
      />
    );
  }

  return (
    <RoleWorkspaceTemplate profile={profile}>
      <Stack direction="row" spacing={1}>
        <Button variant="contained" onClick={() => setView("routines")}>
          Mis rutinas
        </Button>
      </Stack>
      <CoachWorkspace />
    </RoleWorkspaceTemplate>
  );
}
