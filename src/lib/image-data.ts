export const MAX_FIRESTORE_IMAGE_LENGTH = 850_000;

const ACCEPTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export async function imageFileToDataUrl(file: File): Promise<string> {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error("Elige una imagen JPG, PNG, WebP o GIF.");
  }

  if (file.type === "image/gif") {
    const dataUrl = await readAsDataUrl(file);
    if (dataUrl.length > MAX_FIRESTORE_IMAGE_LENGTH) {
      throw new Error(
        "El GIF es demasiado grande para Firestore. Usa un GIF de menos de 600 KB o una imagen JPG, PNG o WebP.",
      );
    }
    return dataUrl;
  }

  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  let width = Math.max(1, Math.round(bitmap.width * scale));
  let height = Math.max(1, Math.round(bitmap.height * scale));

  try {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("El navegador no pudo procesar la imagen.");
      }

      context.drawImage(bitmap, 0, 0, width, height);
      const quality = Math.max(0.42, 0.84 - attempt * 0.07);
      const dataUrl = canvas.toDataURL("image/webp", quality);
      if (dataUrl.length <= MAX_FIRESTORE_IMAGE_LENGTH) return dataUrl;

      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }

  throw new Error(
    "No se pudo reducir la imagen lo suficiente para guardarla en Firestore. Elige una imagen más pequeña.",
  );
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("No se pudo leer la imagen."));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("No se pudo leer la imagen."));
    };
    reader.readAsDataURL(file);
  });
}
