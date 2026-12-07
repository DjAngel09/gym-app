import Chip from "@mui/material/Chip";
import type { UserRole } from "@/lib/user-profile";

const roleLabels: Record<UserRole, string> = {
  student: "Alumno",
  coach: "Entrenador",
  admin: "Admin",
};

const roleColors: Record<UserRole, "default" | "primary" | "secondary"> = {
  student: "default",
  coach: "primary",
  admin: "secondary",
};

export function RoleChip({ role }: { role: UserRole }) {
  return <Chip size="small" label={roleLabels[role]} color={roleColors[role]} />;
}
