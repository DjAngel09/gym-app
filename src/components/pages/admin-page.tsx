"use client";

import { AdminUserManagement } from "@/components/organisms/admin-user-management";
import { RoleWorkspaceTemplate } from "@/components/templates/role-workspace-template";
import { useAuth } from "@/components/providers/auth-provider";

export function AdminPage() {
  const { profile } = useAuth();
  if (!profile || profile.role !== "admin") return null;

  return (
    <RoleWorkspaceTemplate profile={profile}>
      <AdminUserManagement />
    </RoleWorkspaceTemplate>
  );
}
