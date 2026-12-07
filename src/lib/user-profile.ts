export type UserRole = "student" | "coach" | "admin";

export interface UserProfile {
  uid: string;
  email: string;
  emailLower: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  trainerId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StudentPreEnrollment {
  id: string;
  email: string;
  status: "pending" | "linked";
  createdAt: number;
  linkedUid?: string;
}
