import AdminPanelSettingsRounded from "@mui/icons-material/AdminPanelSettingsRounded";
import PersonRemoveAlt1Rounded from "@mui/icons-material/PersonRemoveAlt1Rounded";
import { Avatar, Button, Paper, Stack, Typography } from "@mui/material";
import { RoleChip } from "@/components/atoms/role-chip";
import type { UserRole } from "@/lib/user-profile";

export type AdminUser = {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  trainerId: string | null;
  createdAt: number;
};

export function AdminUserRow({
  user,
  pending,
  onPromote,
  onRemoveCoach,
}: {
  user: AdminUser;
  pending: boolean;
  onPromote: (user: AdminUser) => void;
  onRemoveCoach: (user: AdminUser) => void;
}) {
  return (
    <Paper
      component="li"
      variant="outlined"
      sx={{ listStyle: "none", p: 2, borderRadius: 3 }}
    >
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{ alignItems: { sm: "center" } }}
      >
        <Avatar src={user.photoURL || undefined}>
          {(user.displayName || user.email || "?").slice(0, 1).toUpperCase()}
        </Avatar>
        <Stack sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }} noWrap>
            {user.displayName || "Sin nombre"}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {user.email}
          </Typography>
        </Stack>
        <RoleChip role={user.role} />
        {user.role === "student" && !user.trainerId && (
          <Button
            size="small"
            startIcon={<AdminPanelSettingsRounded />}
            disabled={pending}
            onClick={() => onPromote(user)}
          >
            Hacer entrenador
          </Button>
        )}
        {user.role === "coach" && (
          <Button
            size="small"
            color="error"
            startIcon={<PersonRemoveAlt1Rounded />}
            disabled={pending}
            onClick={() => onRemoveCoach(user)}
          >
            Quitar entrenador
          </Button>
        )}
      </Stack>
    </Paper>
  );
}
