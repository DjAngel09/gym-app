import type { User } from "firebase/auth";

type ApiResponse = Record<string, unknown>;

export async function authenticatedApiRequest<T extends ApiResponse>(
  user: User,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...options,
    headers,
    cache: "no-store",
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error("El servidor devolvió una respuesta inválida.");
  }
  if (!response.ok) {
    const message =
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      typeof result.error === "string"
        ? result.error
        : "No se pudo completar la solicitud.";
    throw new Error(message);
  }
  if (typeof result !== "object" || result === null) {
    throw new Error("El servidor devolvió una respuesta inválida.");
  }
  return result as T;
}
