# Arquitectura General — Armali.Local

## 1. Visión y principios de diseño

**Armali.Local** es un monorepo de aplicaciones de escritorio independientes, construidas sobre tecnologías web (React + TypeScript) y empaquetadas con Electron, que comparten infraestructura, componentes de interfaz y un **espacio de trabajo común sincronizado vía OneDrive**.

Los principios rectores de la arquitectura son:

1. **Local-first sin servidor central**: No existe backend en la nube ni contenedores que mantener. Cada ordenador ejecuta las aplicaciones de forma local contra su copia sincronizada de OneDrive.
2. **Aplicaciones independientes, base compartida**: Cada aplicación vive en su propio directorio (`apps/<nombre>`), se compila y ejecuta de forma aislada, pero reutiliza paquetes internos (`packages/*`) para UI, acceso a disco, configuración del workspace y ciclo de vida de Electron.
3. **Persistencia legible por humanos**: Priorizar archivos de texto plano (`Markdown`, `YAML`, `JSON`) inspeccionables y editables con cualquier editor de texto. Reservar `SQLite` únicamente para casos donde el volumen de datos, las consultas relacionales o el rendimiento lo justifiquen.
4. **Desarrollo ágil (Debug nativo en navegador)**: Aunque la distribución final es en Electron, la capa de acceso al sistema está abstraída para poder desarrollar y depurar la interfaz directamente en el navegador web con *hot reload* instantáneo.
5. **Simplicidad operativa**: Diseñado para un único usuario que trabaja de forma secuencial en distintos ordenadores Windows, evitando la complejidad innecesaria de sincronización en tiempo real (CRDTs, servidores de sync, etc.).

---

## 2. Vista de alto nivel

```mermaid
flowchart TB
    subgraph PC["Ordenador Windows (Cliente)"]
        subgraph Modes["Modos de Ejecución"]
            direction LR
            subgraph ElectronApp["Modo Escritorio (Producción / Dev)"]
                RendererE["React UI (Renderer)"]
                Preload["Preload Bridge (IPC)"]
                Main["Electron Main (Node.js)"]
                RendererE <--> Preload <--> Main
            end
            subgraph WebDebug["Modo Debug Nativo (Navegador)"]
                RendererW["React UI (Browser)"]
                DevBridge["Dev Bridge (Vite / Node HTTP)"]
                RendererW <--> DevBridge
            end
        end

        subgraph SharedCore["Paquetes Compartidos (@armali/*)"]
            Runtime["@armali/runtime (Contrato IPC / HTTP)"]
            Workspace["@armali/workspace (Rutas + Watcher)"]
            Storage["@armali/storage (MD / YAML / JSON / SQLite)"]
        end

        LocalConfig["Config Local (%APPDATA%/Armali.Local/config.json)"]
        OneDriveFolder["Carpeta Local de OneDrive (Workspace)"]
    end

    OneDriveCloud[("OneDrive Cloud Sync")]

    Main --> Workspace
    DevBridge --> Workspace
    RendererE -.-> Runtime
    RendererW -.-> Runtime
    Workspace --> LocalConfig
    Workspace --> Storage
    Storage --> OneDriveFolder
    OneDriveFolder <--> OneDriveCloud
```

---

## 3. Separación de responsabilidades (Capas)

Cada aplicación sigue una separación estricta en tres capas:

| Capa | Entorno | Responsabilidad |
| :--- | :--- | :--- |
| **UI / Renderer** | Navegador / Chromium (React + Nacre) | Presentación, estado de interfaz, formularios, navegación basada en `AppFrame`/`NavFrame`, `TopBar`, `Ribbon`, `Window` y `StatusBar`. **Nunca** accede directamente a `fs`, `path` ni `SQLite`. |
| **Runtime Bridge** | `@armali/runtime` | Interfaz tipada única que consume la UI. En Electron delega en `window.armali` (IPC); en modo web debug delega en peticiones locales al Dev Bridge. |
| **Host / Core** | Node.js (Electron Main o Dev Bridge) | Acceso al sistema de archivos, resolución del workspace, lectura/escritura atómica, vigilancia de cambios y acceso a SQLite. |

> **Identidad visual compartida**: Todas las aplicaciones implementan el sistema de diseño **Nacre** ([docs/design-system/README.md](./design-system/README.md)), asignando a cada app un tono pastel propio (`data-hue`: `mint`, `sky`, `iris`, `orchid`, `apricot`, `butter`) y mostrando el estado del workspace / sincronización en la `StatusBar` inferior.

---

## 4. Doble modo de ejecución

Uno de los objetivos clave es poder desarrollar cómodamente sin depender siempre de levantar una ventana de Electron.

### 4.1. Modo Escritorio (Electron)

- Es el modo de uso real y de empaquetado para Windows.
- El proceso `main` de Electron carga `@armali/workspace` y `@armali/storage`, registra los manejadores IPC y expone una API segura y tipada al renderer mediante `contextBridge` en el script `preload`.
- `contextIsolation: true` y `nodeIntegration: false` activos siempre por seguridad y limpieza arquitectónica.

### 4.2. Modo Debug Nativo (Navegador)

- Permite abrir la aplicación directamente en Chrome/Edge (`http://localhost:<puerto>`) con HMR nativo de Vite y todas las DevTools del navegador.
- Un middleware ligero integrado en Vite (o proceso Node auxiliar proporcionado por `@armali/runtime`) expone los mismos manejadores de workspace y almacenamiento vía HTTP local (`POST /__armali/rpc/:method`) y Server-Sent Events / WebSocket para notificaciones de cambios en archivos.
- La app React detecta automáticamente el entorno:
  - Si existe `window.armali` → usa el transporte **IPC (Electron)**.
  - Si no existe → usa el transporte **HTTP/SSE local (Web Debug)**.
- **Ventaja**: El código React es 100% agnóstico al entorno de ejecución.

---

## 5. Gestión del Workspace (Configuración Local vs. Datos Compartidos)

Dado que la ruta física de OneDrive puede variar entre ordenadores (por ejemplo, distinto nombre de usuario de Windows o distinta letra de unidad), la arquitectura separa estrictamente:

1. **Configuración de máquina (NO sincronizada)**:
   - Ubicada en `%APPDATA%\Armali.Local\config.json` (Windows).
   - Almacena únicamente metadatos locales de ese ordenador:
     - `workspacePath`: ruta absoluta a la carpeta compartida en OneDrive (ej. `C:\Users\carlos\OneDrive\ArmaliWorkspace`).
     - Preferencias locales de ventana por app (posición, tamaño, monitor).
   - Si al arrancar una aplicación no existe `workspacePath` (o la carpeta no es accesible), `@armali/electron-core` muestra un selector nativo de carpeta para configurarlo una sola vez en ese ordenador.

2. **Espacio de trabajo compartido (Sincronizado en OneDrive)**:
   - Contiene los datos de todas las aplicaciones y la configuración global compartida.
   - Todas las aplicaciones del monorepo leen el mismo `config.json` local, por lo que al configurar el workspace en una app, el resto ya lo conocen automáticamente.

Para el detalle de formatos de archivo, estructura interna del workspace y precauciones con OneDrive, consultar [persistence-and-sync.md](./persistence-and-sync.md).
