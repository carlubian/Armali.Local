# Plan de Implementación — Antea (Módulo inicial: Proyectos)

Este documento define el diseño arquitectónico y el plan por fases para construir **Antea**, la primera aplicación de escritorio de `Armali.Local`, diseñada de forma modular desde el primer día y arrancando con el módulo **Proyectos**.

---

## 1. Arquitectura y Estructura en Disco

### 1.1. Estructura en el monorepo
- Aplicación independiente en `apps/antea` (`@armali/antea`), creada a partir de `apps/_template`.
- Reutiliza `@armali/ui` (sistema de diseño **Nacre**, tono `iris` para Proyectos), `@armali/workspace`, `@armali/storage`, `@armali/runtime` y `@armali/electron-core`.
- **Arquitectura modular interna**: Antea cuenta con un registro de módulos (`modules/registry.ts`). El `Launcher` de Nacre presenta los módulos disponibles (inicialmente **Proyectos**) y cada módulo encapsula sus vistas, hooks y handlers RPC, compartiendo tipos/utilidades comunes cuando sea necesario.

### 1.2. Estructura del Workspace en OneDrive (`ArmaliWorkspace/antea/`)
Persistencia 100% en texto plano (`YAML` + `Markdown`) validada con `Zod` y con escritura atómica (`@armali/workspace`). La jerarquía lógica se refleja directamente en carpetas para facilitar el recorrido de agentes de IA externos:

```text
ArmaliWorkspace/antea/
├── _shared/                            # Reservado para datos compartidos entre futuros módulos
└── proyectos/
    ├── catalog.yaml                    # Programas, Ejes (IDs 4 letras únicos) y contador global (lastProjectId)
    ├── instructions.md                 # Instrucciones globales para agentes IA
    └── <AAAA>/                         # Carpeta del Programa (ej. FOOD)
        ├── instructions.md             # Instrucciones IA del Programa
        └── <BBBB>/                     # Carpeta del Eje (ej. DSRT)
            ├── instructions.md         # Instrucciones IA del Eje
            └── <CCCCCC> <Nombre>/      # Carpeta del Proyecto (ej. 001234 Tarta de queso)
                ├── project.yaml        # Metadatos (id numérico, nombre, estado, fechas)
                ├── risks.yaml          # Análisis de riesgos del proyecto
                ├── docs/               # Documentos Markdown y carpetas del usuario
                └── _agent/             # Documentación y memoria específica de agentes IA
```

> **Nota**: La ruta relativa desde `ArmaliWorkspace/antea/proyectos/` coincide directamente con el formato `FOOD/DSRT/001234 Tarta de queso`, ideal tanto para copiar al portapapeles como para agentes externos. Al renombrar un proyecto, un código de 4 letras o migrar un proyecto de eje, el backend mueve/renombra la carpeta de forma segura (sanitizando caracteres inválidos de Windows).

---

## 2. Reglas de Dominio y Navegación

### 2.1. Entidades y reglas clave
- **Programa**: `id` (4 letras mayúsculas `[A-Z]{4}`, único globalmente, editable) + `name` (único). No se puede eliminar si contiene ejes.
- **Eje**: `id` (4 letras mayúsculas `[A-Z]{4}`, único globalmente, editable) + `name` (único) + `programId`. Al eliminar un eje con proyectos, se exige migrarlos antes a otro eje.
- **Proyecto**:
  - `numericId`: entero auto-incremental global (mostrado siempre con 6 cifras: `000001`).
  - **Identificador canónico**: `AAAABBBB-CCCCCC` (calculado dinámicamente a partir de su programa, eje e ID numérico).
  - **Estados**: `planeando`, `activo`, `en pausa`, `completado`, `cancelado`.
  - **Eliminación**: diálogo de confirmación que ofrece como alternativa segura cambiar el estado a **cancelado**; si el usuario confirma el borrado definitivo, se elimina toda la carpeta del proyecto.

### 2.2. Modelo de navegación (Nacre)
- **Launcher**: Pantalla inicial de Antea para entrar al módulo **Proyectos** (y futuros módulos).
- **TopBar (vistas principales del módulo)**: Limpia, con solo dos secciones:
  1. **Proyectos**
  2. **Programas / Ejes**
- **Subpáginas dependientes de un proyecto** (accesibles desde botones en el `Ribbon` al tener un proyecto seleccionado):
  - **Documentos**
  - **Análisis de riesgos**
  - **Instrucciones IA**
  - En estas subpáginas, la `TopBar` muestra un botón **Volver** para regresar a **Proyectos**, junto al contexto del proyecto activo (`AAAABBBB-CCCCCC · Nombre`).

#### Principio de control único (sin duplicidades en la UI)
Regla de referencia para todas las ventanas, subpáginas y futuros módulos de Antea:
- **El `Ribbon` es el único lugar visible para los comandos**: no se duplican botones de acción en cabeceras o pies de paneles (`Window.actions`, `Window.footer`) ni botones CTA en estados vacíos o pantallas de error cuando el comando ya está disponible en el `Ribbon`. En estados vacíos se orienta al usuario indicando qué acción usar en la cinta superior.
- **La `TopBar` concentra la navegación global y el `Launcher`**: los controles propios de la `TopBar` (botón del `Launcher` en la esquina superior izquierda, pestañas de navegación principal y botón **Volver**) no se duplican en el `Ribbon` ni en el cuerpo de las vistas.
- Los menús contextuales de clic derecho (`ContextMenu`) sobre filas o nodos pueden ofrecerse como atajo secundario bajo el cursor, sin añadir botones visibles duplicados.

```mermaid
flowchart LR
    Launcher["Launcher Antea"] --> Proyectos["Proyectos (TopBar)"]
    Launcher --> ProgramasEjes["Programas / Ejes (TopBar)"]
    Proyectos <--> ProgramasEjes
    Proyectos -->|"Ribbon"| Docs["Documentos (+ Volver)"]
    Proyectos -->|"Ribbon"| Riesgos["Análisis de riesgos (+ Volver)"]
    Proyectos -->|"Ribbon"| IA["Instrucciones IA (+ Volver)"]
```

---

## 3. Fases de Implementación

Cada fase produce un incremento funcional verificable tanto en modo navegador (`dev:antea:web`) como en Electron (`dev:antea`).

### Fase 0 — Scaffolding de Antea y Arquitectura Modular
- Crear `apps/antea` a partir de `apps/_template` y registrar scripts `dev:antea` y `dev:antea:web` en el `package.json` raíz.
- Implementar el registro de módulos y el `Launcher` de Antea con el módulo **Proyectos** (`data-hue="iris"`).
- Inicializar la estructura base del workspace (`ArmaliWorkspace/antea/_shared/` y `proyectos/`) y conectar el canal de eventos de `chokidar` (`@armali/workspace`) para sincronización en caliente.

### Fase 1 — Persistencia Base y CRUD de Programas y Ejes
- Definir esquemas `Zod` (`catalog.yaml`, `project.yaml`) y contratos RPC en `src/shared/`.
- Implementar servicios de filesystem en `src/main/handlers/` con validación de unicidad global de IDs `AAAA`/`BBBB`, sanitización de rutas Windows y renombrado atómico de carpetas al editar códigos.
- Construir la pantalla **Programas / Ejes**:
  - Alta, edición (nombre e ID de 4 letras) y baja de Programas y Ejes.
  - Validación de borrado de Programa (impedir si tiene ejes).
  - Flujo guiado de **migración de proyectos** al eliminar un Eje no vacío.

### Fase 2 — Árbol de Proyectos, Ciclo de Vida y Acciones Rápidas
- Construir la pantalla **Proyectos** (`NavFrame`):
  - `TreeView` de 3 niveles (`Programa → Eje → Proyecto`) mostrando el identificador canónico `AAAABBBB-CCCCCC`, nombre e indicador visual de estado.
  - Panel principal con ficha del proyecto seleccionado: edición de nombre, cambio de estado (`planeando`, `activo`, `en pausa`, `completado`, `cancelado`) y opción para migrar el proyecto a otro eje.
- Diálogo de **Nuevo proyecto** con selector dependiente Programa → Eje (al cambiar Programa se vacía Eje), asignación automática del ID de 6 cifras y creación de `project.yaml`, `risks.yaml`, `docs/` y `_agent/`.
- Diálogo de **Eliminar proyecto** con opción rápida **"Cambiar a cancelado"** frente a **"Eliminar definitivamente"**.
- Comandos en `Ribbon` (y `ContextMenu`): abrir subpáginas del proyecto, **Abrir en Explorador**, **Copiar ruta relativa** (`FOOD/DSRT/001234 Nombre`) y **Copiar ID canónico**.
- Botón **Volver** en la `TopBar` para las subpáginas de proyecto.

### Fase 3 — Documentos del Usuario y Visor/Editor Markdown
- Crear un componente reutilizable de documento Markdown sobre `MarkdownView` y `MarkdownEditor` de Nacre:
  - Selector Lectura / Edición en el `Ribbon`.
  - Guardado explícito (`Ctrl+S` + botón en `Ribbon`) con indicador de cambios sin guardar y confirmación al cambiar de archivo o salir.
- Construir la subpágina **Documentos** (`NavFrame` con `TreeView` propio sobre `docs/`):
  - Operaciones: crear carpeta, crear archivo `.md`, renombrar, eliminar y **copiar / cortar / pegar** archivos y carpetas (desde `Ribbon` y `ContextMenu`).
- Activar recarga en caliente con `chokidar` (refrescando el árbol y el documento abierto si no hay cambios locales sin guardar, o avisando al usuario si los hay).

### Fase 4 — Análisis de Riesgos
- **Categorías fijas de riesgo** (validadas en `risks.yaml` mediante `Zod`):
  - `Económico`, `Legal`, `Temporal`, `Comodidad`, `Social`, `Laboral`, `Sanitario`, `Estructural`, `Otros`.
- **Esquema y persistencia (`risks.yaml`)**:
  - Cada riesgo almacena `id`, `title`, `category`, `probability` (entero 1–5), `severity` (entero 1–5), `mitigation` (entero 1–5, siendo 5 el peor caso / menor mitigación), `mitigationPlan` (texto libre), `createdAt` y `updatedAt`.
  - Escritura atómica con `@armali/storage` y recarga en caliente con `chokidar`.
  - El **Nivel de riesgo** (`probability × severity × mitigation`, rango 1–125) se calcula siempre en memoria y no se persiste en disco.
- **Subpágina Análisis de riesgos** (`AppFrame` + `DataTable` ordenable y filtrable por categoría):
  - Columnas: Título, Categoría, Probabilidad (1–5), Severidad (1–5), Mitigación (1–5, 5 = peor caso), Nivel de riesgo (`prob × sev × mit`).
  - Resaltado visual por umbrales acompañado de icono y etiqueta: `< 25` Bajo (`mint`), `25–59` Medio (`butter`), `≥ 60` Crítico (`coral`).
- **CRUD y plan de mitigación** (siguiendo el principio de control único):
  - Acciones en `Ribbon` y `ContextMenu` de fila: **Nuevo riesgo**, **Editar**, **Plan de mitigación** y **Eliminar**.
  - Popup/diálogo dedicado para consultar y editar el **plan de mitigación** en texto libre, además de poder editarlo al crear o modificar el riesgo.

### Fase 5 — Instrucciones por Jerarquía (Agentes de IA)
- **Contratos y persistencia (`instructions.md` + `_agent/`)**:
  - Contratos `Zod` y handlers RPC dedicados (`proyectos:ai:*`) para consultar el estado de los 3 niveles jerárquicos y operar sobre la memoria del proyecto en `_agent/` reutilizando el servicio de documentos de la Fase 3 (`documents-fs.ts`).
  - **Creación bajo demanda**: leer `instructions.md` en cualquiera de los 3 niveles nunca crea archivos vacíos en disco; el archivo se crea automáticamente de forma atómica (`@armali/workspace`) al guardarlo por primera vez.
  - Sincronización en caliente con `chokidar`: cualquier creación, edición o borrado realizado por agentes externos refresca el árbol y el documento abierto (mostrando aviso de conflicto si hay cambios locales sin guardar).
- **Subpágina Instrucciones IA** (`NavFrame` con `TreeView` jerárquico de 4 niveles):
  - Árbol específico con 4 niveles claramente diferenciados por icono, tono y estado (`Activo` / `Sin crear` en los niveles fijos; contador de archivos en `_agent/`):
    1. **Globales** (`proyectos/instructions.md`)
    2. **Programa** (`<AAAA>/instructions.md`)
    3. **Eje** (`<AAAA>/<BBBB>/instructions.md`)
    4. **Memoria del proyecto** (árbol completo de carpetas y `.md` dentro de `_agent/`).
  - Reutilización de `MarkdownDocumentPane`, `markdownRibbon`, `UnsavedChangesDialog` y `ProjectDocsDialogs` (parametrizado para `_agent/`):
    - Lectura / Edición y guardado explícito (`Ctrl+S` + botón en `Ribbon`) con confirmación de cambios sin guardar al cambiar de nivel/archivo, volver o abrir el `Launcher`.
    - Operaciones de árbol (nuevo doc, nueva carpeta, renombrar, eliminar, copiar/cortar/pegar) restringidas a `_agent/` desde `Ribbon` y `ContextMenu`, manteniendo protegidos los archivos fijos `instructions.md` y respetando el principio de control único.

### Fase 6 — Pulido, Pruebas y Verificación Final
- Tests unitarios de la lógica de dominio y filesystem (generación de IDs, sanitización, renombrado de códigos, migración de ejes, cálculo de riesgos).
- Manejo amigable de errores de validación `Zod` (ediciones manuales externas) y estados vacíos.
- Verificación completa de `pnpm typecheck`, `pnpm build` y pruebas manuales en modo navegador (`dev:antea:web`) y escritorio (`dev:antea`).

---

## 4. Decisiones aplazadas a su fase correspondiente
- **Futuras iteraciones (fuera del alcance inicial)**: Drag & drop en el árbol de documentos, autoguardado opcional, adjuntos binarios/imágenes en Markdown y nuevos módulos conectados en el `Launcher` de Antea.
