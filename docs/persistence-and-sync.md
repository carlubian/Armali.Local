# Persistencia y Sincronización con OneDrive — Armali.Local

Este documento establece los criterios de almacenamiento de datos y las buenas prácticas técnicas para operar de forma fiable sobre una carpeta local sincronizada con **OneDrive** en Windows.

---

## 1. Filosofía de persistencia: Texto primero, SQLite solo cuando hace falta

El objetivo es que los datos sean **duraderos, transparentes y recuperables sin depender del software** (si algún día dejas de usar una app, sigues pudiendo leer tus archivos con cualquier editor).

### Matriz de decisión de formatos

| Formato | Cuándo usarlo | Librería |
| :--- | :--- | :--- |
| **Markdown + Frontmatter (`.md`)** | Documentos con texto largo, notas, diarios, registros descriptivos que además llevan metadatos estructurados (fecha, etiquetas, estado, ID). | `gray-matter` + `zod` |
| **YAML (`.yaml`)** | Configuración legible, catálogos pequeños, listas estructuradas editables a mano por el usuario. | `yaml` + `zod` |
| **JSON (`.json`)** | Estructuras de datos generadas principalmente por la app (colecciones medianas, índices, estados estructurados) con formato legible (*pretty-printed* con 2 espacios). | `JSON` + `zod` |
| **SQLite (`.db`)** | Solo cuando se necesite: miles de registros, consultas complejas/agregaciones, búsqueda full-text (FTS5) o relaciones entre múltiples tablas. | `better-sqlite3` (+ `drizzle-orm`) |

> **Regla práctica**: Si los datos caben cómodamente en memoria y son menos de ~1.000 elementos, un archivo YAML/JSON o una carpeta de archivos Markdown suele ser mejor opción que SQLite.

---

## 2. Organización del Workspace en OneDrive

Cada ordenador configura su ruta local hacia la carpeta compartida (por ejemplo, `C:\Users\<usuario>\OneDrive\ArmaliWorkspace`). Dentro de esa carpeta, la estructura recomendada es:

```text
ArmaliWorkspace/
├── workspace.yaml                 # Metadatos del workspace (versión de formato, nombre, fecha creación)
├── _shared/                       # Datos compartidos entre varias aplicaciones
│   ├── settings.yaml              # Preferencias globales sincronizadas (tema, idioma, etc.)
│   └── tags.yaml                  # Ejemplo: taxonomías o catálogos comunes
├── <app-a>/                       # Datos propios de la aplicación A
│   ├── config.yaml                # Configuración específica de la app A
│   ├── items/                     # Ejemplo: un archivo .md o .yaml por entidad
│   │   ├── 2026-12-30-ejemplo.md
│   │   └── ...
│   └── assets/                    # Imágenes o adjuntos referenciados con rutas relativas
├── <app-b>/                       # Datos propios de la aplicación B
│   └── data.db                    # Ejemplo de app que sí requiere SQLite
└── _backups/                      # (Opcional) Copias automáticas puntuales antes de migraciones
```

### Separación estricta de configuración local vs. sincronizada

- **Sincronizado (dentro de OneDrive)**: Todo lo anterior (`ArmaliWorkspace/`).
- **Local por máquina (`%APPDATA%\Armali.Local\`)**:
  - `config.json`: contiene la ruta `workspacePath` de ese PC y el estado de ventanas (posición/tamaño).
  - Cachés temporales o índices reconstruibles que no tiene sentido sincronizar en la nube.

---

## 3. Reglas de oro para trabajar con OneDrive en Windows

Aunque haya un único usuario y no se edite simultáneamente en dos ordenadores, el cliente de sincronización de OneDrive en Windows tiene particularidades que `@armali/workspace` y `@armali/storage` deben gestionar por diseño:

### 3.1. Escritura atómica y bloqueos temporales (`EBUSY` / `EPERM`)

Cuando OneDrive está subiendo un archivo recién modificado, Windows puede mantener un bloqueo breve sobre él.

- **Escritura atómica**: Escribir primero en un archivo temporal hermano (ej. `archivo.yaml.tmp`) y luego renombrarlo (`fs.rename`) al destino final. Así nunca queda un archivo corrupto o a medias si la app se cierra de golpe.
- **Reintentos con backoff**: En Windows, `fs.rename` o `fs.writeFile` sobre una carpeta de OneDrive puede lanzar `EBUSY` o `EPERM` durante unos milisegundos. `@armali/workspace` debe encapsular todas las escrituras con un pequeño bucle de reintentos (ej. 3-5 intentos con pausas de 50-150 ms).
- **Archivos "Files On-Demand"**: Recomendar marcar la carpeta `ArmaliWorkspace` en Windows como **"Mantener siempre en este dispositivo"** (*Always keep on this device*) para evitar latencias o fallos al leer archivos sin conexión.

### 3.2. Uso seguro de SQLite sobre OneDrive

SQLite es excelente, pero el modo `WAL` (*Write-Ahead Logging*) crea archivos auxiliares (`-wal`, `-shm`) que pueden desincronizarse si OneDrive sube uno antes que otro.

Reglas obligatorias en `@armali/storage` cuando una app use SQLite dentro del workspace:

1. **Usar `journal_mode = DELETE`** (en lugar de `WAL`) para bases de datos almacenadas directamente en OneDrive. Al terminar cada transacción, todos los datos quedan consolidados en un único archivo `.db`.
2. **Cerrar la conexión limpiamente**: Cerrar la base de datos al salir de la aplicación (`app.on('before-quit')`) y evitar dejar transacciones abiertas.
3. **Alternativa recomendada (Índice derivado)**: Siempre que sea posible, usar archivos de texto (`.md` / `.yaml`) como **fuente de verdad** en OneDrive y mantener SQLite únicamente como caché/índice local en `%LOCALAPPDATA%\Armali.Local\<app>\cache.db` (reconstruible al arrancar). Esto elimina al 100% cualquier riesgo de corrupción de BD por sincronización.

### 3.3. Detección de cambios externos

Cuando cambias de ordenador, OneDrive descarga los archivos actualizados en segundo plano.

- `@armali/workspace` utiliza `chokidar` con un *debounce* (ej. 300-500 ms) para vigilar la carpeta de la aplicación activa.
- Cuando se detecta un cambio externo (que no fue originado por la propia app en los últimos milisegundos), se emite un evento al renderer vía `@armali/runtime` para invalidar las consultas de `TanStack Query` y refrescar la vista automáticamente.

### 3.4. Tolerancia a ediciones manuales y conflictos accidentales

- **Validación con Zod**: Al leer cualquier `.json`, `.yaml` o frontmatter `.md`, se valida contra su esquema `Zod`. Si el usuario editó el archivo a mano y dejó un error de sintaxis, la app **no debe crashear ni sobrescribir el archivo**; debe mostrar un aviso claro indicando la ruta del archivo y el error exacto.
- **Detección simple de copias en conflicto de OneDrive**: Si por olvido una app quedó abierta en dos ordenadores y OneDrive genera un archivo con el sufijo de nombre de equipo (ej. `notas-DESKTOP-ABC123.yaml`), `@armali/workspace` puede detectarlo al arrancar y mostrar una notificación discreta al usuario para que lo revise manualmente.
- **Rutas relativas y portables**: Dentro de los archivos de datos nunca se deben guardar rutas absolutas de Windows (`C:\Users\...`). Toda referencia a imágenes o archivos adjuntos debe ser relativa al workspace o a la carpeta de la app usando `/` como separador.
