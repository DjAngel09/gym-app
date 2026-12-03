# Forma

Forma es una PWA para planear rutinas semanales, registrar entrenamientos y consultar el progreso. El acceso se realiza con Google y los datos de cada cuenta se guardan en Cloud Firestore.

## Desarrollo

Requisitos: Node.js 20.9 o posterior.

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`. Configura las variables `NEXT_PUBLIC_FIREBASE_*` del archivo `.env.local` (consulta `.env.example`) antes de iniciar la app.

Para probar el build de producción:

```bash
npm run build
npm start
```

## Configuración de Firebase

1. En Firebase Authentication, activa el proveedor Google y agrega `localhost` y el dominio de Vercel en **Authorized domains**.
2. Crea la base de Cloud Firestore en el proyecto `gym-app-3941f`.
3. Publica las reglas incluidas en `firestore.rules`:

   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules --project gym-app-3941f
   ```

4. Configura en Vercel las mismas variables `NEXT_PUBLIC_FIREBASE_*` usadas en `.env.local` y vuelve a desplegar.

La configuración web de Firebase se entrega al navegador y no es una contraseña; las reglas de Firestore son las que protegen los datos, aislándolos por UID. No se inicializa Firebase Analytics en esta integración.

## Datos e imágenes

- Rutinas, sesiones e imágenes se guardan bajo `users/{uid}` en Firestore; no se migran datos antiguos de IndexedDB.
- Cada imagen se guarda como Base64 en un documento independiente para mantenerse dentro del límite de 1 MiB por documento. JPG, PNG y WebP se reducen en el navegador; GIF debe caber dentro del límite de la app.
- No se usa Firebase Storage, pero las imágenes en Firestore consumen almacenamiento, lecturas y transferencia de Firestore; el Base64 puede agotar sus cuotas gratuitas más rápido.
- Firestore requiere conexión para sincronizar. El temporizador de descanso y su notificación siguen sujetos a las limitaciones del navegador y del sistema operativo.
- El respaldo JSON descarga los datos de Firestore y su restauración reemplaza los datos de la cuenta actual.

## Arquitectura de interfaz

- `src/theme/theme.ts` centraliza los tokens visuales y los valores predeterminados de Material UI.
- `src/components/providers/` integra Material UI con el App Router de Next.js.
- `src/components/atoms/` contiene piezas reutilizables de interfaz, como botones e iconos.
- `src/components/molecules/` reúne componentes compuestos, como encabezados y tarjetas de métricas.
- `src/components/organisms/` contiene secciones completas, como la pantalla de acceso.
- `src/components/workout-app.tsx` conserva el estado y los flujos principales de entrenamiento.
- `src/lib/firebase/` configura los clientes de Firebase; `src/lib/firestore-db.ts` encapsula el acceso a Firestore.

Al añadir interfaz, reutiliza primero el tema y los componentes atómicos; evita introducir colores o controles duplicados en cada vista.

La PWA requiere HTTPS en dispositivos reales; `localhost` también se considera un origen seguro para desarrollo. La interfaz puede abrirse sin conexión, pero la autenticación y los datos de Firestore requieren internet.

## Funcionalidades

- Rutinas por día de la semana con ejercicios creados manualmente.
- Series objetivo, carga, repeticiones, imagen de referencia y descansos configurables.
- Registro de resultados reales y reanudación de una sesión activa.
- Historial y gráfica por ejercicio para cargas o repeticiones.
- Temporizador de descanso y aviso cuando termina, si el navegador mantiene la app activa y permite notificaciones.
- Respaldo JSON descargable y restaurable, incluidas las imágenes.
- Caché de la interfaz para volver a abrir la app después de la primera carga.

Los avisos de descanso no requieren backend. Si el sistema suspende o cierra la PWA, el navegador puede pausar el temporizador; al volver, la app calcula el tiempo restante. La entrega puntual de notificaciones con la PWA cerrada no está garantizada por las API web locales.

## Comandos

- `npm run dev`: servidor de desarrollo.
- `npm run build`: build de producción.
- `npm start`: sirve el build de producción.
- `npm run lint`: ESLint.
- `npm run typecheck`: comprobación TypeScript.
