# MOTA — My Own Travel Agency

Aplicación web full-stack en español que genera itinerarios de viaje personalizados mediante IA (OpenAI GPT-4o). Los usuarios se registran, introducen sus preferencias de viaje y reciben un itinerario detallado por streaming en tiempo real.

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Frontend | React 19 + Vite 7 + Tailwind CSS 4 |
| Backend | Express 5 + Node.js 24 |
| Base de datos | PostgreSQL + Drizzle ORM |
| Auth | Clerk |
| IA | OpenAI GPT-4o (streaming SSE) |
| Monorepo | pnpm workspaces |
| API Contract | OpenAPI 3 + Orval (codegen) |

---

## Estructura del proyecto

```
mota/
├── artifacts/
│   ├── mota/              # Frontend React + Vite (app web)
│   ├── mota-mobile/       # App móvil (Expo / React Native)
│   └── api-server/        # Backend Express
├── lib/
│   ├── db/                # Schema PostgreSQL + Drizzle
│   ├── api-spec/          # OpenAPI spec + codegen config
│   ├── api-client-react/  # Hooks React Query (generados)
│   └── api-zod/           # Schemas Zod (generados)
├── scripts/               # Utilidades
├── .env.example           # Variables de entorno necesarias (sin valores reales)
└── README.md
```

---

## Requisitos previos

- Node.js 24+
- pnpm 10+
- PostgreSQL 15+ (local o cloud)
- Cuenta en [Clerk](https://clerk.com)
- API Key de [OpenAI](https://platform.openai.com)

---

## Instalación y arranque local

### 1. Clonar el repositorio

```bash
git clone https://github.com/tu-usuario/mota.git
cd mota
pnpm install
```

### 2. Variables de entorno

```bash
cp .env.example .env
# Edita .env con tus valores reales
```

Consulta la sección [Variables de entorno](#variables-de-entorno) para descripción detallada de cada variable. El archivo `.env.example` en la raíz del repositorio contiene todas las variables necesarias con comentarios explicativos.

### 3. Crear la base de datos

```bash
# Aplica el schema a tu base de datos local
pnpm --filter @workspace/db run push
```

### 4. Arrancar los servicios

En dos terminales separadas:

```bash
# Terminal 1 — Backend
cd artifacts/api-server
pnpm dev
# → http://localhost:8080

# Terminal 2 — Frontend
cd artifacts/mota
pnpm dev
# → http://localhost:5173
```

Para que el frontend llame al backend en local, añade en `artifacts/mota/.env`:

```
VITE_API_URL=http://localhost:8080
```

### 5. Typecheck y build

```bash
# Typecheck completo
pnpm run typecheck

# Build de todos los paquetes
pnpm run build

# Regenerar hooks y schemas desde OpenAPI
pnpm --filter @workspace/api-spec run codegen
```

---

## Variables de entorno

### Backend (`artifacts/api-server/.env`)

| Variable | Requerida | Descripción |
|---|---|---|
| `DATABASE_URL` | ✅ | Connection string PostgreSQL |
| `PORT` | ✅ | Puerto del servidor (ej. `8080`) |
| `NODE_ENV` | ✅ | `development` o `production` |
| `CLERK_SECRET_KEY` | ✅ | Clave secreta de Clerk |
| `CLERK_PUBLISHABLE_KEY` | ✅ | Clave pública de Clerk |
| `OPENAI_API_KEY` | ✅* | API Key de OpenAI (*en Replit se provisiona automáticamente) |
| `SESSION_SECRET` | ✅ | String aleatorio largo para sesiones |
| `ALLOWED_ORIGINS` | ⚠️ prod | URLs del frontend separadas por comas (ej. `https://mota.vercel.app`) |

### Frontend (`artifacts/mota/.env`)

| Variable | Requerida | Descripción |
|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | ✅ | Clave pública de Clerk |
| `VITE_API_URL` | ⚠️ separado | URL del backend cuando no están en el mismo dominio (ej. `https://mota-api.railway.app`) |
| `PORT` | — | Puerto del servidor Vite (por defecto `5173`) |
| `BASE_PATH` | — | Base path de la app (por defecto `/`) |

---

## Despliegue en producción

### Arquitectura recomendada

```
Usuario → Vercel (frontend) → Railway/Render (API) → Neon/Supabase (PostgreSQL)
```

### Frontend en Vercel

1. Conecta tu repositorio GitHub en [vercel.com](https://vercel.com)
2. Configura el proyecto:
   - **Root Directory**: `artifacts/mota`
   - **Build Command**: `pnpm --filter @workspace/mota run build`
   - **Output Directory**: `dist/public`
   - **Install Command**: `pnpm install`
3. Añade las variables de entorno en Vercel:
   - `VITE_CLERK_PUBLISHABLE_KEY`
   - `VITE_API_URL` → URL de tu API en Railway

### Backend en Railway

1. Crea un nuevo proyecto en [railway.app](https://railway.app)
2. Conecta el mismo repositorio GitHub
3. Configura:
   - **Start Command**: `node --enable-source-maps artifacts/api-server/dist/index.mjs`
   - **Build Command**: `pnpm install && pnpm --filter @workspace/api-server run build`
4. Añade las variables de entorno:
   - `DATABASE_URL` (Railway puede provisionar PostgreSQL automáticamente)
   - `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`
   - `OPENAI_API_KEY`
   - `SESSION_SECRET`
   - `ALLOWED_ORIGINS` → URL de tu frontend en Vercel
   - `NODE_ENV=production`
   - `PORT=8080`

### Base de datos en producción

Opciones recomendadas: [Neon](https://neon.tech) (serverless), [Supabase](https://supabase.com), o PostgreSQL de Railway.

Para aplicar el schema en producción:

```bash
DATABASE_URL=<tu-url-de-produccion> pnpm --filter @workspace/db run push
```

---

## Desarrollo en Replit

Este proyecto está optimizado para Replit. En el entorno Replit:

- El frontend y el backend se sirven a través de un proxy inverso compartido
- `VITE_API_URL` no es necesaria (las llamadas son relativas: `/api/...`)
- `BASE_PATH` y `PORT` son inyectadas automáticamente por los workflows
- Los plugins `@replit/*` de Vite solo se cargan cuando `REPL_ID` está definida

---

## Pendiente antes de producción

Lista de tareas técnicas que deben completarse antes del primer despliegue real. El proyecto puede seguir creciendo en Replit mientras tanto, pero estas tareas deben abordarse antes de lanzar a producción.

| # | Tarea | Prioridad | Notas |
|---|---|---|---|
| 1 | **Migrar de `drizzle push` a migraciones versionadas** | Alta | `drizzle-kit push` es solo para desarrollo. En producción se necesitan ficheros de migración (`drizzle-kit generate` + `drizzle-kit migrate`) para que los cambios de schema sean reproducibles y reversibles. |
| 2 | **Simplificar integración de Clerk** | Alta | El backend usa `publishableKeyFromHost` y un proxy middleware específicos de Replit. En Railway/Render hay que sustituirlo por la configuración estándar de `@clerk/express` con `CLERK_SECRET_KEY` y `CLERK_PUBLISHABLE_KEY` directamente. |
| 3 | **Revisar overrides de esbuild en `pnpm-workspace.yaml`** | Media | Los overrides actuales excluyen todas las plataformas excepto Linux (optimización de Replit). Esto impide `pnpm install` en Mac/Windows. Hay que eliminarlos o hacerlos condicionales antes de que otros desarrolladores clonen el repo. |
| 4 | **Verificar deploy del frontend en Vercel con `VITE_API_URL`** | Alta | Confirmar que el build de Vercel pasa correctamente, que las rutas de React Router funcionan con el rewrite `/* → /index.html`, y que las llamadas al API usan la URL de Railway. |
| 5 | **Verificar deploy del backend en Railway/Render con `ALLOWED_ORIGINS`** | Alta | Confirmar que el servidor arranca, que el healthcheck `/api/healthz` responde, y que el CORS solo permite el dominio de Vercel en producción. |
| 6 | **Auditar y documentar todas las variables de entorno** | Media | Los `.env.example` actuales son un buen punto de partida. Antes de producción, revisar que no falta ninguna variable y que todas están configuradas en los paneles de Vercel y Railway. |

> **Filosofía del proyecto**: Replit para prototipar rápido → GitHub como repositorio principal → Vercel para frontend → Railway/Render para backend.

---

## Comandos útiles

```bash
# Regenerar código desde OpenAPI spec
pnpm --filter @workspace/api-spec run codegen

# Aplicar cambios de schema a la BD (dev)
pnpm --filter @workspace/db run push

# Typecheck completo
pnpm run typecheck

# Build completo
pnpm run build
```
