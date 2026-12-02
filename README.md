# Forma

Forma es una PWA personal para planear rutinas semanales, registrar entrenamientos y consultar el progreso en cargas y repeticiones. No usa cuentas ni servicios en la nube: rutinas, sesiones e imágenes se guardan en IndexedDB en el dispositivo.

## Desarrollo

Requisitos: Node.js 20.9 o posterior.

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`. Para probar el comportamiento de instalación y uso sin conexión, usa el build de producción:

```bash
npm run build
npm start
```

La PWA requiere HTTPS en dispositivos reales; `localhost` también se considera un origen seguro para desarrollo. Abre la app una vez con conexión para instalarla y guardar su shell local.

## Funcionalidades

- Rutinas por día de la semana con ejercicios creados manualmente.
- Series objetivo, carga, repeticiones, imagen de referencia y descansos configurables.
- Registro de resultados reales y reanudación de una sesión activa.
- Historial y gráfica por ejercicio para cargas o repeticiones.
- Temporizador de descanso y aviso cuando termina, si el navegador mantiene la app activa y permite notificaciones.
- Respaldo JSON descargable y restaurable, incluidas las imágenes.
- Caché de la aplicación para volver a abrirla sin conexión después de la primera carga.

Los avisos de descanso no requieren backend. Si el sistema suspende o cierra la PWA, el navegador puede pausar el temporizador; al volver, la app calcula el tiempo restante. La entrega puntual de notificaciones con la PWA cerrada no está garantizada por las API web locales.

## Comandos

- `npm run dev`: servidor de desarrollo.
- `npm run build`: build de producción.
- `npm start`: sirve el build de producción.
- `npm run lint`: ESLint.
- `npm run typecheck`: comprobación TypeScript.
