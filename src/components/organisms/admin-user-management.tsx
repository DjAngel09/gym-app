"use client";

import SearchRounded from "@mui/icons-material/SearchRounded";
import {
  Alert,
  Button,
  CircularProgress,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AdminUserRow, type AdminUser } from "@/components/molecules/admin-user-row";
import { useAuth } from "@/components/providers/auth-provider";
import { authenticatedApiRequest } from "@/lib/api-client";

type AdminUserPage = {
  users: AdminUser[];
  nextCursor: string | null;
};

export function AdminUserManagement() {
  const { user } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [searchValue, setSearchValue] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingUid, setPendingUid] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadUsers = useCallback(
    async (append: boolean, search: string, nextCursor?: string | null) => {
      if (!user) return;
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (nextCursor) params.set("cursor", nextCursor);
      try {
        const result = await authenticatedApiRequest<AdminUserPage>(
          user,
          `/api/admin/users?${params.toString()}`,
        );
        setUsers((current) =>
          append ? [...current, ...result.users] : result.users,
        );
        setCursor(result.nextCursor);
        setError("");
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "No se pudo cargar la lista de usuarios.",
        );
      } finally {
        setLoading(false);
      }
    },
    [user],
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadUsers(false, ""));
  }, [loadUsers]);

  const searchUsers = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const search = searchValue.trim();
    setActiveSearch(search);
    setCursor(null);
    setNotice("");
    setLoading(true);
    void loadUsers(false, search);
  };

  const promote = async (target: AdminUser) => {
    if (!user) return;
    setPendingUid(target.uid);
    setError("");
    setNotice("");
    try {
      await authenticatedApiRequest(user, "/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ uid: target.uid }),
      });
      setNotice(`${target.email} ahora tiene rol de entrenador.`);
      await loadUsers(false, activeSearch);
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "No se pudo actualizar el rol.",
      );
    } finally {
      setPendingUid("");
    }
  };

  const removeCoach = async (target: AdminUser) => {
    if (!user) return;
    const confirmed = window.confirm(
      `¿Quitar el rol de entrenador a ${target.email}? Sus alumnos quedarán sin entrenador y sus rutinas asignadas se conservarán como rutinas propias. No se eliminará su cuenta de Google.`,
    );
    if (!confirmed) return;

    setPendingUid(target.uid);
    setError("");
    setNotice("");
    try {
      const result = await authenticatedApiRequest<{
        unlinkedStudents: number;
      }>(user, "/api/admin/users", {
        method: "DELETE",
        body: JSON.stringify({ uid: target.uid }),
      });
      setNotice(
        `Se quitó el rol de entrenador. ${result.unlinkedStudents} alumnos quedaron desvinculados.`,
      );
      await loadUsers(false, activeSearch);
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "No se pudo quitar el rol de entrenador.",
      );
    } finally {
      setPendingUid("");
    }
  };

  return (
    <Stack spacing={2.5}>
      <div>
        <Typography variant="overline" color="text.secondary">
          ADMINISTRACIÓN
        </Typography>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
          Usuarios de Forma
        </Typography>
        <Typography color="text.secondary">
          Los usuarios nuevos comienzan como alumnos. Desde aquí puedes
          promover o retirar entrenadores.
        </Typography>
      </div>

      <Stack
        component="form"
        direction={{ xs: "column", sm: "row" }}
        spacing={1.5}
        onSubmit={searchUsers}
      >
        <TextField
          fullWidth
          label="Buscar por correo"
          value={searchValue}
          onChange={(event) => setSearchValue(event.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded />
                </InputAdornment>
              ),
            },
          }}
        />
        <Button type="submit" variant="contained">
          Buscar
        </Button>
        {activeSearch && (
          <Button
            type="button"
            color="inherit"
            onClick={() => {
              setSearchValue("");
              setActiveSearch("");
              setCursor(null);
              setLoading(true);
              void loadUsers(false, "");
            }}
          >
            Limpiar
          </Button>
        )}
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}

      {users.length > 0 ? (
        <Stack component="ul" spacing={1.5} sx={{ p: 0, m: 0 }}>
          {users.map((item) => (
            <AdminUserRow
              key={item.uid}
              user={item}
              pending={pendingUid === item.uid}
              onPromote={promote}
              onRemoveCoach={removeCoach}
            />
          ))}
        </Stack>
      ) : loading ? (
        <Stack sx={{ alignItems: "center", py: 6 }}>
          <CircularProgress />
        </Stack>
      ) : (
        <Alert severity="info">
          {activeSearch
            ? "No se encontraron usuarios con ese correo."
            : "Todavía no hay usuarios registrados."}
        </Alert>
      )}

      {cursor && (
        <Button
          disabled={loading}
          onClick={() => {
            setLoading(true);
            void loadUsers(true, activeSearch, cursor);
          }}
        >
          Cargar más usuarios
        </Button>
      )}
    </Stack>
  );
}
