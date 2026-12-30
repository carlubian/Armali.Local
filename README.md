# Armali.Local

Monorepo de aplicaciones de escritorio independientes, basadas en **React + TypeScript + Electron**, diseñadas bajo un enfoque **local-first** sin servidor central. Todas las aplicaciones comparten stack tecnológico, componentes de interfaz y un **espacio de trabajo común sincronizado a través de OneDrive**.

---

## Principios clave

- **Apps independientes, infraestructura compartida**: Cada aplicación se desarrolla, compila y distribuye por separado en Windows, reutilizando paquetes comunes (`@armali/*`).
- **Espacio de trabajo en OneDrive**: Cada PC apunta a su carpeta local de OneDrive mediante una configuración local (`%APPDATA%\Armali.Local\config.json`), compartiendo los datos entre ordenadores sin infraestructura en la nube.
- **Persistencia simple y legible**: Uso prioritario de archivos de texto plano (`Markdown` con frontmatter, `YAML`, `JSON`) validados con `Zod`. `SQLite` se reserva únicamente para casos que requieran mayor rendimiento o consultas relacionales.
- **Debug nativo en navegador**: La capa de acceso al sistema (`@armali/runtime`) abstrae Electron IPC para poder ejecutar y depurar cualquier aplicación directamente en el navegador con Vite HMR.

---

## Resumen del Stack

- **Monorepo**: `pnpm` workspaces + `Turborepo` + `TypeScript` (strict)
- **Frontend**: `React 19`, `Vite`, **Nacre (`@armali/ui`)** + `Tailwind CSS v4`, `Phosphor Icons`, fuentes locales `Onest` y `JetBrains Mono`, `TanStack Query`, `Zustand`, `marked`
- **Escritorio**: `Electron` + `electron-vite` + `electron-builder` (Windows)
- **Persistencia**: `gray-matter`, `yaml`, `zod`, `better-sqlite3` (+ `drizzle-orm` opcional), `chokidar`

---

## Documentación

| Documento | Contenido |
| :--- | :--- |
| [Arquitectura General](./docs/architecture.md) | Principios de diseño, capas, doble modo de ejecución (Electron + Debug Web) y configuración del workspace. |
| [Stack Tecnológico](./docs/tech-stack.md) | Librerías elegidas para monorepo, React, Electron, persistencia y convenciones de dependencias. |
| [Estructura del Monorepo](./docs/repo-structure.md) | Árbol de directorios (`apps/` y `packages/`), anatomía de una app, fronteras entre paquetes y scripts estándar. |
| [Persistencia y OneDrive](./docs/persistence-and-sync.md) | Criterios de formatos (MD/YAML/JSON vs SQLite), estructura del workspace en OneDrive y patrones de I/O seguros en Windows. |
| [Sistema de Diseño — Nacre](./docs/design-system/README.md) | Guía visual, tokens ([tokens.md](./docs/design-system/api/tokens.md)), fuentes locales, iconos Phosphor y catálogo de componentes UI. |
