# Forma

Forma es una PWA para planear rutinas semanales, registrar entrenamientos y consultar el progreso. El acceso se realiza con Google y los datos de cada cuenta se guardan en Cloud Firestore.

## Desarrollo

Requisitos: Node.js 20.9 o posterior.

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`. Configura las variables `NEXT_PUBLIC_FIREBASE_*` del archivo `.env.local` (consulta `.env.example`) antes de iniciar la app.
Para los endpoints de roles, añade también `FIREBASE_SERVICE_ACCOUNT` con el JSON de la cuenta de servicio en una sola línea a `.env.local`. No subas ese archivo ni compartas el JSON. Reinicia `npm run dev` después de cambiar variables de entorno.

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

4. Crea una cuenta de servicio en **Configuración del proyecto → Cuentas de servicio** y asigna sus permisos mínimos para Firebase Authentication y Cloud Firestore. Guarda su JSON privado fuera del repositorio y configura su contenido completo en la variable de servidor `FIREBASE_SERVICE_ACCOUNT`. No lo agregues a Git ni lo uses como variable `NEXT_PUBLIC_*`.
5. Configura en Vercel las variables `NEXT_PUBLIC_FIREBASE_*` y `FIREBASE_SERVICE_ACCOUNT`, y vuelve a desplegar.
6. Inicia sesión una vez con la cuenta que será administradora. En Firestore, cambia manualmente `users/{uid}.role` de `student` a `admin`. El UID está disponible en Firebase Authentication. Las reglas impiden que el navegador cambie roles.

La configuración web de Firebase se entrega al navegador y no es una contraseña; las reglas de Firestore son las que protegen los datos, aislándolos por UID. No se inicializa Firebase Analytics en esta integración.

## Roles y asignación de alumnos

- Toda cuenta nueva comienza como `student`. Un administrador puede convertir alumnos sin entrenador en `coach` desde el panel de usuarios.
- El entrenador registra el correo exacto de Google del alumno en su espacio y le avisa por otro medio. No se envían correos desde Forma. Cuando el alumno inicia sesión con ese correo verificado, se vincula automáticamente; si ya tenía cuenta, el vínculo se aplica al registrarlo.
- Un alumno vinculado a un entrenador puede consultar e iniciar las rutinas asignadas, pero no crear ni editar rutinas propias mientras siga vinculado. Puede seguir registrando sesiones y progreso.
- Al quitar el rol de entrenador, las cuentas de sus alumnos se desvinculan y las rutinas asignadas se conservan como rutinas personales. No se eliminan cuentas de Google.
- La cuenta de servicio es necesaria para los endpoints protegidos de administración, inscripción y asignación. Configúrala también en cada entorno de despliegue (Preview y Production).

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
- `src/components/molecules/` reúne componentes compuestos, como encabezados, filas de usuario y formularios.
- `src/components/organisms/` contiene secciones completas de trabajo, acceso y administración.
- `src/components/templates/` proporciona estructura compartida para las áreas de usuario.
- `src/components/pages/` organiza las vistas por rol y la pantalla de entrenamiento.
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
