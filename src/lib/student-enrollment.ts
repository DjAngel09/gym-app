import { createHash } from "node:crypto";

export function normalizeEmail(email: string) {
  return email.trim().toLocaleLowerCase("en-US");
}

export function studentEnrollmentId(email: string) {
  return createHash("sha256").update(normalizeEmail(email)).digest("hex");
}
