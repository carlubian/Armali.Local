# Plan de Implementación — Antea (Módulo: Calendario)

Este documento define el diseño arquitectónico, las reglas de dominio y el plan por fases para incorporar el módulo **Calendario** en **Antea** (`apps/antea`), reutilizando el componente `Calendar` del sistema de diseño **Nacre** (`@armali/ui`) y la infraestructura de persistencia local sincronizada con OneDrive (`@armali/workspace` y `@armali/storage`).

---

## 1. Arquitectura y Estructura en Disco

### 1.1. Integración en Antea
- **Registro modular**: se registra `calendarioModule` en `apps/antea/src/renderer/modules/registry.ts` dentro de `ANTEA_MODULES`, lo que añade automáticamente el acceso directo **Calendario** en el `Launcher` de Antea:
  - `id`: `'calendario'`
  - `name`: `'Calendario'`
  - `group`: `'Módulos'`
  - `icon`: `'calendar-dots'`
  - `hue`: `'sky'`
- **Aislamiento**: el módulo encapsula sus contratos (`src/shared/calendario.ts`), servicio de filesystem (`src/main/services/calendario-fs.ts`), handlers RPC (`src/main/handlers/calendario.ts`) y vistas/hooks (`src/renderer/modules/calendario/`).

### 1.2. Estructura del Workspace en OneDrive (`ArmaliWorkspace/antea/calendario/`)
Persistencia 100 % en texto plano (**un archivo YAML por año**) validada con `Zod`, con escritura atómica (`@armali/storage` + `@armali/workspace`) y recarga en caliente vía `chokidar`:

```text
ArmaliWorkspace/antea/
├── _shared/
├── proyectos/
└── calendario/
    ├── 2026.yaml        # Solo días del 2026 con cambios manuales o nota diaria
    └── 2027.yaml        # Creado bajo demanda al guardar el primer cambio en 2027
```

#### Formato de `<YYYY>.yaml` (modelo *sparse* y normalizado)
```yaml
schemaVersion: 1
year: 2026
days:
  "2026-12-24":
    rest: true
    note: |-
      Cena de Nochebuena en familia.
  "2026-12-26":
    rest: false
    remote: true
  "2026-12-27":
    away: true
```

Reglas de persistencia:
1. **Creación bajo demanda**: leer un año cuyo archivo aún no existe devuelve `{ schemaVersion: 1, year, days: {} }` sin crear archivos vacíos en disco.
2. **Solo diferencias respecto a los valores por defecto**:
   - `rest`: solo se persiste si difiere del valor por defecto del día (`false` en sábados/domingos para desactivar el descanso por defecto, o `true` en lunes–viernes).
   - `remote`: solo se persiste si es `true`.
   - `away`: solo se persiste si es `true`.
   - `note`: solo se persiste si tras recortar espacios extremos contiene texto; una nota vaciada se elimina del objeto del día.
3. **Limpieza automática**: si tras una edición un día queda sin cambios respecto a sus valores por defecto y sin nota, su clave se elimina de `days`.
4. **Orden cronológico**: las claves de `days` se guardan ordenadas ascendentemente (`YYYY-MM-DD`) para mantener archivos legibles para humanos y agentes de IA.
5. **Cruce de años en la cuadrícula mensual**: los meses de enero y diciembre muestran días de la primera/última semana pertenecientes al año adyacente. Al consultar un mes (`calendario:getMonth`), el backend carga todos los años cubiertos por la cuadrícula visible (1 o 2 archivos) y al guardar un día (`calendario:updateDay`) enruta la escritura al archivo `<YYYY>.yaml` del año de esa fecha.

---

## 2. Reglas de Dominio, UI y Navegación (Nacre)

### 2.1. Selectores diarios y prioridad visual
- Cada día dispone de **tres selectores booleanos independientes**:
  1. **Descanso** (`rest` · icono `coffee` · tono `iris`)
  2. **Teletrabajo** (`remote` · icono `laptop` · tono `mint`)
  3. **Fuera de casa** (`away` · icono `suitcase-rolling` · tono `apricot`)
- **Valores por defecto**: sábados y domingos aparecen con **Descanso** activado; de lunes a viernes no hay ningún selector activado.
- **Orden de prioridad del color de fondo**: **Fuera de casa > Teletrabajo > Descanso** (orden por defecto de `Nacre.Calendar`). El color de fondo de la celda refleja únicamente el ajuste activo más prioritario, mientras que los iconos del resto de ajustes activos permanecen iluminados en su propio color.

### 2.2. Nota diaria
- Texto plano opcional por día, editado mediante el diálogo integrado en `Nacre.Calendar` (`Dialog` + `TextArea`, guardado automático al cerrar).
- Los días con nota muestran el indicador visual de nota (`note-pencil`) y un breve avance en la vista mensual.
- El acceso a la nota diaria se realiza desde el **menú contextual** de cada día (y mantiene también el acceso directo desde el indicador de nota, `Enter` o doble clic propios del componente `Nacre.Calendar`).

### 2.3. Estructura de pantalla y principio de control único
```mermaid
flowchart LR
    Launcher["Launcher Antea"] --> Calendario["Calendario (AppFrame + TopBar)"]
    Calendario --> Ribbon["Ribbon: Navegación de mes + Utilidades"]
    Calendario --> Grid["Window (flush) + Nacre.Calendar (es-ES)"]
    Grid -->|"Menú contextual / indicador"| NoteDialog["Diálogo de Nota diaria (texto plano)"]
```

- **TopBar**: botón de `Launcher` + identidad del módulo **Calendario** (`calendar-dots`, tono `sky`).
- **Ribbon** (único lugar visible para navegación mensual y utilidades):
  - Grupo **Mes**: **Mes anterior**, **Hoy** (deshabilitado si ya se está en el mes actual) y **Mes siguiente**.
  - Grupo **Workspace**: **Actualizar** y **Abrir carpeta** (abre `ArmaliWorkspace/antea/calendario/` en el Explorador en modo Electron; si falta workspace, ofrece configurar la carpeta).
- **Cuerpo (`Window` con `flush`)**: renderiza `<Calendar />` en modo controlado (`month` / `onMonthChange`, `locale="es-ES"`, `weekStart={1}`), mostrando el título del mes, la leyenda con contadores mensuales y la cuadrícula mensual a altura completa.
  - Para respetar el **principio de control único** y evitar duplicar los botones de cambio de mes que viven en el `Ribbon`, se oculta la botonera interna `.nc-cal-nav` dentro del módulo Calendario mediante una regla CSS acotada, manteniendo intactos el encabezado del mes, la leyenda y los atajos de teclado (`PageUp`, `PageDown`, flechas, `Enter`, `Shift+F10`).
- **StatusBar**: barra de estado compartida de Antea (`Antea · Calendario`, última sincronización y ruta del workspace).

---

## 3. Fases de Implementación

Cada fase produce un incremento verificable tanto en modo navegador (`dev:antea:web`) como en Electron (`dev:antea`).

### Fase 1 — Contratos, Persistencia YAML por Año y Handlers RPC
- **Workspace de Antea**:
  - Añadir `ANTEA_CALENDAR_DIR = 'calendario'` y `calendarDirExists` a `apps/antea/src/shared/workspace.ts`.
  - Actualizar `resolveAnteaDirs` y `antea:initWorkspace` en `apps/antea/src/main/handlers/workspace.ts` para asegurar la creación de `ArmaliWorkspace/antea/calendario/`.
- **Contratos y esquemas (`apps/antea/src/shared/calendario.ts`)**:
  - Esquemas `Zod`: `DayKeySchema` (`YYYY-MM-DD` válida), `MonthKeySchema` (`YYYY-MM`), `CalendarDayEntrySchema`, `CalendarYearFileSchema`, `GetCalendarMonthInputSchema`, `GetCalendarMonthResultSchema`, `UpdateCalendarDayInputSchema` y `UpdateCalendarDayResultSchema`.
  - Helpers puros compartidos: cálculo de semanas/años visibles de un mes (`weekStart = 1`), detección de fin de semana y normalización *sparse* de una entrada diaria.
- **Servicio de filesystem (`apps/antea/src/main/services/calendario-fs.ts`)**:
  - `getCalendarMonth(calendarDir, input)`: lee los archivos `<YYYY>.yaml` necesarios para las semanas visibles del mes (sin crear archivos inexistentes) y devuelve el mapa combinado `days`.
  - `updateCalendarDay(calendarDir, input)`: lee el archivo del año correspondiente, aplica el cambio parcial (`rest`, `remote`, `away`, `note`), normaliza contra los valores por defecto, elimina el día si quedó vacío, ordena claves cronológicamente y escribe de forma atómica con `@armali/storage`.
- **Handlers RPC (`apps/antea/src/main/handlers/calendario.ts`)**:
  - `calendario:getMonth`
  - `calendario:updateDay`
  - `calendario:openFolder` (abre `ArmaliWorkspace/antea/calendario/` en el Explorador del sistema).
  - Registrar `createCalendarioHandlers()` en `apps/antea/src/main/handlers/index.ts`.
- **Pruebas unitarias (`apps/antea/src/main/services/calendario-fs.test.ts`)**:
  - Lectura de año inexistente sin crear archivo.
  - Persistencia *sparse* y normalización (sábado/domingo con `rest: false`, lunes–viernes con `rest: true`, borrado automático al volver a valores por defecto).
  - Guardado y borrado de `note` (texto largo multilínea y texto vacío/espacios).
  - Carga correcta en meses con cruce de año (diciembre y enero).
  - Tolerancia y error descriptivo ante archivos YAML editados manualmente con formato inválido.

### Fase 2 — Módulo UI Calendario, Registro en Launcher y Sincronización
- **Hook de datos (`apps/antea/src/renderer/modules/calendario/hooks/useCalendarMonth.ts`)**:
  - Consulta `TanStack Query` sobre `calendario:getMonth` con clave `['antea', 'calendario', 'month', month]` (se invalida automáticamente cuando `chokidar` emite `workspace:changed`).
  - Mutación `calendario:updateDay` con **actualización optimista** para que los clics en los selectores diarios se sientan instantáneos, con reversión y aviso `Toast` si falla la escritura.
  - Acción `openFolder` vía `calendario:openFolder`.
- **Vista del módulo (`apps/antea/src/renderer/modules/calendario/CalendarioModule.tsx`)**:
  - Composición con `AppFrame`, `TopBar`, `Ribbon` (grupos **Mes** y **Workspace**), `Window` (`flush`) con `<Calendar />` en `es-ES` y `statusBar`.
  - Gestión de estados: sin workspace configurado, cargando y error de validación `Zod` (mostrando aviso claro sin sobrescribir el YAML).
- **Definición y registro**:
  - Crear `apps/antea/src/renderer/modules/calendario/index.ts` (`calendarioModule`).
  - Registrar `calendarioModule` en `apps/antea/src/renderer/modules/registry.ts`.
  - Añadir estilo acotado en `apps/antea/src/renderer/styles.css` (`.antea-calendar-window .nc-cal-nav { display: none; }`) para mantener la navegación mensual exclusivamente en el `Ribbon`.

### Fase 3 — Pulido, Pruebas y Verificación Final
- Ejecutar tests unitarios (`calendario-fs.test.ts` y resto de tests existentes de Antea).
- Verificar `pnpm typecheck` y `pnpm build` en el monorepo.
- Revisión manual en modo navegador (`dev:antea:web`) y escritorio (`dev:antea`):
  - Apertura desde el `Launcher` y cambio entre **Proyectos** y **Calendario**.
  - Navegación mensual desde el `Ribbon` (Mes anterior, Hoy, Mes siguiente), incluyendo cruce de año.
  - Valores por defecto en fines de semana, prioridad visual (`Fuera de casa > Teletrabajo > Descanso`) y persistencia *sparse* en `<YYYY>.yaml`.
  - Menú contextual de cada día para abrir/editar/vaciar la nota diaria y visualización del indicador en la cuadrícula.
  - Sincronización en caliente al modificar manualmente `<YYYY>.yaml` en disco.
