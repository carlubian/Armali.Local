# Estructura del Monorepo — Armali.Local

El repositorio se organiza como un monorepo gestionado con **pnpm workspaces** y **Turborepo**, separando claramente las aplicaciones ejecutables (`apps/`) de las librerías internas reutilizables (`packages/`).

---

## 1. Árbol de directorios

```text
Armali.Local/
├── apps/                          # Aplicaciones independientes (cada una empaquetable por separado)
│   ├── _template/                 # Plantilla base para crear nuevas apps rápidamente
│   ├── <app-a>/                   # Ejemplo: gestor de notas / tareas / finanzas...
│   └── <app-b>/
├── packages/                      # Paquetes internos compartidos (@armali/*)
│   ├── ui/                        # @armali/ui — Implementación React/ESM del sistema de diseño Nacre (tokens, fuentes, componentes)
│   ├── workspace/                 # @armali/workspace — Config local, rutas de OneDrive, I/O seguro y watcher
│   ├── storage/                   # @armali/storage — Parsers MD/YAML/JSON + Zod + adaptador SQLite
│   ├── runtime/                   # @armali/runtime — Contrato IPC/RPC unificado + Vite Dev Bridge
│   ├── electron-core/             # @armali/electron-core — Boilerplate de Electron (ventana, IPC, menús)
│   └── config/                    # @armali/config — Presets compartidos (tsconfig, eslint, prettier)
├── docs/                          # Documentación de arquitectura, guías y sistema de diseño
│   ├── architecture.md
│   ├── tech-stack.md
│   ├── repo-structure.md
│   ├── persistence-and-sync.md
│   └── design-system/             # Especificación completa de Nacre (tokens, API, previews, fuentes y fuente base)
├── pnpm-workspace.yaml            # Definición de workspaces y catálogo central de versiones
├── turbo.json                     # Pipeline de tareas (build, dev, lint, typecheck, test)
├── package.json                   # Scripts raíz y devDependencies globales
└── README.md
```

---

## 2. Estructura interna de cada aplicación (`apps/<nombre>`)

Todas las aplicaciones siguen exactamente la misma anatomía basada en `electron-vite` para reducir la fricción al cambiar de proyecto:

```text
apps/<nombre>/
├── src/
│   ├── main/                      # Proceso Main de Electron (Node.js)
│   │   ├── index.ts               # Arranque usando @armali/electron-core
│   │   └── handlers/              # Handlers IPC/RPC específicos del dominio de esta app
│   ├── preload/                   # Puente seguro contextBridge
│   │   └── index.ts               # Expone window.armali tipado
│   ├── renderer/                  # Aplicación React (agnóstica a Electron/Web)
│   │   ├── index.html
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── routes/                # Pantallas / vistas de la app
│   │   ├── components/            # Componentes locales de la app
│   │   └── hooks/                 # Hooks sobre @armali/runtime y TanStack Query
│   └── shared/                    # Tipos TypeScript y esquemas Zod compartidos entre main y renderer
│       ├── schemas.ts
│       └── contract.ts            # Definición de canales/métodos RPC de la app
├── electron.vite.config.ts        # Configuración Electron + Vite
├── vite.web.config.ts             # Configuración ligera para modo Debug Nativo en navegador
├── electron-builder.yml           # Configuración de empaquetado (.exe portable / NSIS)
├── package.json
└── tsconfig.json
```

---

## 3. Responsabilidad de los paquetes compartidos (`packages/*`)

| Paquete | Entorno | Qué contiene |
| :--- | :--- | :--- |
| **`@armali/ui`** | Renderer (Browser) | Paquete ESM/TSX del sistema de diseño **Nacre** (basado en `docs/design-system/`): `tokens.css`, clases `.nc-*`, fuentes locales (`Onest`, `JetBrains Mono`), iconos Phosphor, componentes de marco (`AppFrame`, `NavFrame`, `TopBar`, `Ribbon`, `StatusBar`, `Window`) y controles, más el mapeo `@theme` para Tailwind CSS v4. |
| **`@armali/workspace`** | Host (Node.js) | Lectura/escritura de `%APPDATA%/Armali.Local/config.json`, resolución segura de rutas dentro del workspace (previniendo path traversal), escritura atómica con reintentos para Windows/OneDrive y `chokidar` watcher con debounce. |
| **`@armali/storage`** | Host (Node.js) | Utilidades de alto nivel para leer/escribir `.md` (con frontmatter), `.yaml` y `.json` validados con `Zod`, además de un helper para abrir/cerrar bases de datos `SQLite` de forma segura para OneDrive. |
| **`@armali/runtime`** | Mixto (Browser + Node) | Define la interfaz estándar de comunicación y provee: (1) cliente React que auto-detecta Electron vs Web, y (2) plugin/middleware de Vite para exponer los handlers de `src/main/handlers` por HTTP/SSE en modo Debug Nativo. |
| **`@armali/electron-core`** | Host (Electron Main) | Crea la ventana principal con persistencia de tamaño/posición, aplica configuración de seguridad (`contextIsolation: true`), gestiona el diálogo de selección inicial del workspace de OneDrive y registra los handlers base. |
| **`@armali/config`** | Tooling | Archivos base `tsconfig.base.json`, `tsconfig.react.json`, `tsconfig.node.json`, configuración de ESLint y Prettier. |

---

## 4. Reglas de fronteras entre paquetes

Para mantener el monorepo limpio y evitar dependencias circulares:

1. **Las aplicaciones (`apps/*`) nunca se importan entre sí.** Si dos aplicaciones necesitan compartir modelos de datos, utilidades o componentes, ese código se extrae a `packages/*` (o a un paquete de dominio como `@armali/domain-<tema>`).
2. **Separación Node vs. Browser**:
   - `@armali/ui` solo puede contener código compatible con navegador.
   - `@armali/workspace`, `@armali/storage` y `@armali/electron-core` son exclusivos de Node.js.
   - `@armali/runtime` expone puntos de entrada separados (`@armali/runtime/client` para React y `@armali/runtime/node` para Electron/Vite).
3. **Los datos compartidos entre apps** se coordinan a través de esquemas en `packages/` y rutas acordadas dentro del workspace de OneDrive (ver [persistence-and-sync.md](./persistence-and-sync.md)), nunca acoplando las apps en tiempo de ejecución.

---

## 5. Scripts estándar esperados

Desde la raíz del repositorio (orquestados con `pnpm` y `turbo`):

```bash
# Ejecutar una app concreta en modo Escritorio (Electron + HMR)
pnpm --filter @armali/<app> dev

# Ejecutar una app concreta en modo Debug Nativo (solo navegador + Dev Bridge)
pnpm --filter @armali/<app> dev:web

# Construir y empaquetar una app para Windows (.exe)
pnpm --filter @armali/<app> dist:win

# Comprobaciones globales del monorepo
pnpm lint
pnpm typecheck
pnpm test
```

---

## 6. Cómo añadir una nueva aplicación

1. Copiar `apps/_template` a `apps/<nueva-app>`.
2. Actualizar `name` (`@armali/<nueva-app>`) y metadatos de `electron-builder.yml` (nombre de ventana, `appId`, icono).
3. Definir los esquemas de datos (`src/shared/schemas.ts`) y la carpeta asignada dentro del workspace (`<workspace>/<nueva-app>/`).
4. Implementar los handlers en `src/main/handlers/` y la interfaz en `src/renderer/`.
5. Ejecutar `pnpm install` en la raíz para enlazar el nuevo workspace.
