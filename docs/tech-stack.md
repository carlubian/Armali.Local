# Stack Tecnológico — Armali.Local

Este documento define las librerías, herramientas y versiones base compartidas por todas las aplicaciones del monorepo. El criterio de selección prioriza **simplicidad**, **ecosistema 100% TypeScript**, **mantenimiento a largo plazo** y **buena experiencia de desarrollo en Windows**.

---

## 1. Monorepo y Herramientas de Build

| Categoría | Herramienta | Motivo de elección |
| :--- | :--- | :--- |
| **Runtime** | **Node.js (LTS)** | Entorno unificado para tooling, scripts de build y proceso Main de Electron. |
| **Gestor de paquetes** | **pnpm** (Workspaces) | Rápido, eficiente en disco (symlink store) y soporte nativo de monorepos con protocolo `workspace:*`. |
| **Orquestador de tareas** | **Turborepo** | Caché local de builds/lint/tests y ejecución paralela respetando el grafo de dependencias entre `packages/` y `apps/`. |
| **Lenguaje** | **TypeScript** (`strict: true`) | Tipado compartido de extremo a extremo entre proceso Main, IPC/RPC y componentes React. |
| **Linting y Formato** | **ESLint + Prettier** | Estándar del ecosistema React/Tailwind/Electron con configuraciones compartidas en `packages/config-*`. |
| **Testing** | **Vitest** (+ Testing Library) | Integración nativa con Vite y TypeScript; sirve tanto para lógica de almacenamiento (Node) como para componentes React. |

---

## 2. Frontend (React) y Sistema de Diseño (Nacre)

La capa visual de todas las aplicaciones sigue el sistema de diseño **Nacre** (especificación completa en [docs/design-system/README.md](./design-system/README.md)): una estética oscura (*dark glass-and-pastel*, tema `dusk`) orientada a software de escritorio con ventanas, barra de comandos (*Ribbon*) y barra de estado (*StatusBar*).

| Categoría | Librería / Tecnología | Uso principal |
| :--- | :--- | :--- |
| **Framework UI** | **React 19** | Base de todas las interfaces de usuario. *(Nota: el bundle UMD de referencia de Nacre apunta a React 18, pero en el monorepo se integra su código fuente `components/src/` como paquete ESM/TSX en `@armali/ui` sobre React 19).* |
| **Bundler / Dev Server** | **Vite** | Arranque instantáneo y HMR rápido tanto en modo Web Debug como integrado en Electron. |
| **Sistema de Diseño / UI** | **Nacre (`@armali/ui`)** | Componentes de escritorio propios (`AppFrame`, `NavFrame`, `TopBar`, `Ribbon`, `StatusBar`, `Window`, `Dialog`, `ContextMenu`, `DataTable`, `TreeView`, `Calendar`, `MarkdownEditor`, `MarkdownView`, controles de formulario, etc.). |
| **Estilos** | **Nacre Tokens (`tokens.css` / `.nc-*`) + Tailwind CSS v4** | Nacre define tokens semánticos (glass, colores pastel, radios, tipografía) y clases base `.nc-*`. Tailwind CSS v4 complementa con utilidades de layout/espaciado en cada app, mapeadas a las variables CSS de Nacre vía `@theme`. |
| **Iconografía** | **Phosphor Icons** (MIT) | Familia oficial de Nacre: estilo *duotone* desde `22px` y *regular* por debajo, consumidos mediante `Nacre.Icon` (y ampliables con `@phosphor-icons/react` si faltara alguno). |
| **Tipografía** | **Onest** + **JetBrains Mono** | Servidas localmente en `.woff2` (100% offline). `Onest` para UI y lectura (`text-prose`); `JetBrains Mono` para código y edición Markdown (`text-source`). |
| **Renderizado Markdown** | **marked** (v15) | Motor de renderizado en solo lectura usado por `MarkdownView` de Nacre. |
| **Enrutamiento** | **TanStack Router** *(o React Router)* | Navegación tipada entre páginas dentro de cada aplicación (enlazada a las pestañas del `TopBar`). |
| **Estado de UI / Datos** | **Zustand** + **TanStack Query** | `Zustand` para estado local de interfaz; `TanStack Query` para lecturas/mutaciones asíncronas contra `@armali/runtime` (con caché e invalidación automática al detectar cambios en disco). |

---

## 3. Contenedor de Escritorio (Windows)

| Categoría | Librería | Uso principal |
| :--- | :--- | :--- |
| **Runtime de escritorio** | **Electron** | Ejecución como app nativa de escritorio en Windows con acceso completo a Node.js (FS, SQLite, diálogos nativos). |
| **Integración Vite + Electron** | **electron-vite** | Unifica la compilación y el modo desarrollo de los tres procesos (`main`, `preload`, `renderer`) en un único `electron.vite.config.ts`. |
| **Empaquetado / Instalador** | **electron-builder** | Genera ejecutables portables (`.exe` sin instalación) o instaladores NSIS para Windows. |

> **Nota sobre distribución en Windows**: Para uso personal en varios ordenadores, generar builds **portables** o instaladores NSIS por usuario (sin requerir permisos de administrador ni firma de código comercial) simplifica enormemente el despliegue.

---

## 4. Persistencia y Sistema de Archivos

| Categoría | Librería | Uso principal |
| :--- | :--- | :--- |
| **Validación de esquemas** | **Zod** | Validar y tipar cualquier archivo JSON/YAML/Frontmatter leído de disco, protegiendo la app ante ediciones manuales con errores. |
| **YAML** | **yaml** | Parseo y serialización moderna de YAML (preserva legibilidad y soporta YAML 1.2). |
| **Markdown + Frontmatter** | **gray-matter** | Lectura y escritura de archivos `.md` con cabecera YAML (metadatos estructurados + cuerpo en Markdown). |
| **SQLite** | **better-sqlite3** | Driver SQLite nativo, síncrono y muy rápido para el proceso Main de Electron (sin servidores externos). |
| **ORM / Queries SQLite** | **Drizzle ORM** *(opcional por app)* | Consultas tipadas y migraciones sencillas cuando una app necesite SQLite. |
| **Vigilancia de archivos** | **chokidar** | Detectar cambios externos en el workspace (por ejemplo, cuando OneDrive termina de sincronizar archivos modificados en otro PC). |

---

## 5. Convenciones de Dependencias

- **Dependencias nativas de Node** (`better-sqlite3`, `chokidar`, `fs`) solo se declaran en paquetes de servidor/host (`@armali/storage`, `@armali/workspace`) y en la parte `main` de las apps; **nunca** en código React (`renderer`).
- Las versiones de librerías críticas (`react`, `typescript`, `electron`, `tailwindcss`, `zod`) se centralizan mediante el **catálogo de pnpm** (`pnpm-workspace.yaml` → `catalog:`) para evitar divergencias entre aplicaciones.
- Cada aplicación puede añadir librerías específicas de su dominio (por ejemplo, gráficas, editores de texto enriquecido, procesamiento de PDFs), pero debe reutilizar siempre el stack base para UI, routing, validación y persistencia.
