# Plan de Implementación — Fenrir X4 (v1)

Este documento define el diseño arquitectónico, las reglas de dominio, el motor de lectura de datos de **X4: Foundations** y el plan por fases para construir la primera versión de **Fenrir** (`apps/fenrir`) dentro del monorepo `Armali.Local`.

Fenrir actúa como aplicación *companion* offline de X4: Foundations (juego base, DLCs oficiales y extensiones de la comunidad habilitadas). No se conecta en directo al juego: indexa los datos estáticos en un formato ligero persistido en OneDrive y analiza partidas guardadas bajo demanda para explorar el mapa de la galaxia y su estado diplomático.

---

## 1. Arquitectura y Estructura en Disco

### 1.1. Estructura en el monorepo
- Aplicación independiente en `apps/fenrir` (`@armali/fenrir`), creada a partir de `apps/_template`.
- Reutiliza `@armali/ui` (sistema de diseño **Nacre**, tono `sky` para la identidad de la app; dentro del lienzo del mapa se usan los colores oficiales de facción de X4), `@armali/workspace`, `@armali/storage`, `@armali/runtime` y `@armali/electron-core`.
- Scripts en el `package.json` raíz: `dev:fenrir`, `dev:fenrir:web` (puerto Vite `5175` para convivir con Antea `5174`) y `dist:fenrir`.
- **Dependencias específicas del dominio (exclusivas de `main` / Node.js, nunca en `renderer`)**:
  - `@xmldom/xmldom` + `xpath`: aplicación fiel de parches XML diff (RFC 5261 `<diff>`) sobre datos estáticos de DLCs y extensiones.
  - `saxes` (+ `node:zlib`): análisis XML en *streaming* de bajo consumo de memoria para partidas guardadas `.xml.gz` y `.xml` (que descomprimidas superan habitualmente 300 MB–1 GB).

### 1.2. Separación estricta: Configuración local vs. Workspace en OneDrive
Siguiendo [persistence-and-sync.md](../../persistence-and-sync.md), ninguna ruta absoluta de Windows se guarda en OneDrive:

1. **Configuración local por máquina (`%APPDATA%\Armali.Local\fenrir.local.json`)** — *NO sincronizada*:
   - `x4InstallPath`: ruta local de instalación de X4: Foundations (contiene los `.cat`/`.dat` base y la carpeta `extensions/`).
   - `x4UserDataPath`: ruta local de datos de usuario de X4 (`Documents\Egosoft\X4\<steamId>` o `Documents\Egosoft\X4`, donde residen `content.xml` con el estado habilitado de extensiones y la subcarpeta `save/`).
   - Se ofrece autodetección inicial de rutas habituales de Steam y `Documents\Egosoft\X4`, siempre editable manualmente desde la app.

2. **Workspace compartido en OneDrive (`ArmaliWorkspace/fenrir/`)** — *Sincronizado, legible y validado con `Zod` + escritura atómica*:

```text
ArmaliWorkspace/fenrir/
├── config.yaml                  # Preferencias portables de la app (capas visibles por defecto, etc.)
├── static-universe.json         # Índice procesado del universo estático (galaxia, clusters, sectores, conexiones, facciones, colores, luz solar, recursos y extensiones cargadas)
└── saves/
    ├── index.json               # Catálogo ligero de resúmenes de partidas guardadas procesadas
    └── <saveKey>.json           # Resumen mínimo de una partida analizada (metadatos, propietarios/disputa de sectores y matriz diplomática)
```

> **Regla de persistencia de partidas guardadas**: Nunca se copia una partida guardada completa (`.xml.gz` / `.xml`) a OneDrive. Cada archivo `saves/<saveKey>.json` almacena únicamente los datos mínimos necesarios para la vista de análisis (metadatos de la partida, propietario actual y estado de disputa por sector, y matriz de relaciones entre facciones, típicamente < 100 KB), junto con una huella del origen (`sourceFileName`, `sourceSize`, `sourceMtimeMs`) para detectar si el archivo cambió y ofrecer reanalizarlo.

---

## 2. Motor de Datos de X4: Foundations

### 2.1. Sistema de Archivos Virtual (VFS) y Extensiones
El motor de lectura en `apps/fenrir/src/main/x4/` reproduce el orden de carga del motor de X4 sin extraer archivos a disco:

1. **Lectura directa de `.cat` / `.dat`**:
   - Cada `.cat` lista `<rutaRelativa> <tamañoBytes> <timestamp> <md5>` (parseado desde la derecha para tolerar rutas con espacios).
   - Los archivos `*_sig.cat` se ignoran.
   - El `.dat` es la concatenación binaria exacta en el mismo orden; se mantiene un índice en memoria `rutaNormalizada → { datPath, offset, size }` y se leen únicamente los rangos de bytes necesarios mediante `FileHandle.read`.
2. **Soporte híbrido (catálogos y archivos sueltos)**:
   - Se leen los catálogos base (`01.cat`..`NN.cat` en orden ascendente) y cualquier archivo suelto en la carpeta raíz.
   - Se escanean todas las subcarpetas de `<x4InstallPath>/extensions/*` leyendo su `content.xml` (`id`, `name`, `version`, `enabled` por defecto y `<dependency>`).
   - Se cruza el estado habilitado con `<x4UserDataPath>/content.xml` (override del usuario en el juego). Solo se cargan las extensiones habilitadas (no hay gestión manual de activación de mods en la v1).
   - Las extensiones habilitadas se ordenan topológicamente por dependencias (DLCs `ego_dlc_*` y dependencias primero; desempate alfabético).
   - Por cada extensión se aplican en orden:
     1. `subst_##.cat`/`.dat` (sustitución completa de archivos base; garantiza preparación para conversiones globales como SWI).
     2. `ext_##.cat`/`.dat` (archivos nuevos o parches `<diff>`).
     3. Archivos sueltos extraídos dentro de la carpeta de la extensión (nuevos, sustituciones o parches `<diff>`).
3. **Motor de parcheo XML diff (RFC 5261)**:
   - Cuando un archivo XML de extensión tiene raíz `<diff>`, se aplican secuencialmente sus operaciones `<add>` (`pos="prepend|append|before|after"` y atributos `@attr`), `<replace>` y `<remove>` usando XPath 1.0 sobre `@xmldom/xmldom` + `xpath`.
   - Si un selector XPath de un mod no encuentra destino, se registra una advertencia en el resumen del indexado sin abortar el proceso completo.

### 2.2. Extracción del Universo Estático (`static-universe.json`)
A partir del VFS resuelto, el indexador extrae un snapshot autocontenido:

- **Localización en inglés**: carga y fusión de `t/0001-l044.xml` (con respaldo `t/0001.xml`) del juego base y extensiones; resolución recursiva de tokens `{pageId,tId}` y eliminación de comentarios entre paréntesis `(...)` no escapados propios de Egosoft.
- **Índice de macros (`index/macros.xml`)**: mapa *case-insensitive* de macro → ruta VFS para localizar el macro de galaxia activo, clusters, sectores y zonas (permitiendo galaxias reemplazadas por conversiones globales).
- **Geometría de galaxia, clusters y sub-sectores**:
  - Posiciones `(x, z)` de clusters desde el macro de galaxia (`maps/xu_ep2_universe/galaxy.xml` o el macro de galaxia activo), proyectadas a 2D top-down `(x, -z)`.
  - Cálculo automático del espaciado/radio hexagonal a partir de la distancia mínima entre clusters vecinos para adaptarse a cualquier mapa vanilla o modificado.
  - Sub-sectores dentro de cada cluster con sus offsets relativos `(x, z)` para subdividir clusters multi-sector en sub-hexágonos al estilo del mapa in-game.
- **Conexiones entre sectores**:
  - Extracción de **Jump Gates**, **Accelerators** y **Superhighways** (inter-cluster e intra-cluster).
  - Se incluyen **todas** las conexiones, también las inactivas al inicio de partida (marcadas con `initiallyActive: boolean`), para que aparezcan siempre en modo planificación.
- **Facciones y colores in-game**:
  - `libraries/factions.xml` + `libraries/colors.xml` → `id`, nombre visible en inglés, nombre corto, color RGB/hex oficial del juego y relaciones diplomáticas base.
- **Propietario inicial, luz solar y materias primas**:
  - `libraries/mapdefaults.xml` (complementado con `libraries/god.xml` para propietarios iniciales cuando aplique) → nombre inglés del sector, factor/porcentaje de luz solar y facción propietaria inicial (`null` si es neutral).
  - Regiones de recursos por sector (`sectors.xml` + `libraries/region_definitions.xml` + `libraries/regionyields.xml`) → cantidad agregada estimada por materia prima (`ore`, `silicon`, `ice`, `methane`, `hydrogen`, `helium`, `nividium`, `rawscrap`), sin geometría de regiones sobre el mapa.

### 2.3. Analizador Streaming de Partidas Guardadas (`saves/<saveKey>.json`)
- Lectura en streaming (`createReadStream` → `zlib.createGunzip()` si `.gz` → `saxes`), ejecutada fuera del hilo de renderizado (en un `worker_threads` o proceso asíncrono no bloqueante con emisión de progreso hacia la `StatusBar`).
- Extrae exclusivamente:
  1. `<info>`: nombre de partida, fecha, tiempo jugado, versión del juego, nombre del jugador y lista de parches/extensiones de la partida.
  2. `<factions>`: relaciones actuales entre facciones (incluyendo `player`). Si una pareja no figura explícitamente en el save, se recurre a la relación base de `static-universe.json` (o `0`).
  3. `<universe>`: propietario actual (`owner`) y estado `contested` de cada sector (`macro`).
- En pantalla, los datos del save se combinan con `static-universe.json` (geometría, nombres, conexiones, luz solar, recursos y colores). Si el save contiene sectores ausentes en `static-universe.json`, se muestra un aviso discreto sugiriendo refrescar los datos estáticos.

---

## 3. Reglas de Dominio, UI y Navegación (Nacre)

### 3.1. Pantallas y Principio de Control Único
La aplicación utiliza `AppFrame` de Nacre (sin scroll de página): la ventana principal (`Window` con `flush` y `active`) contiene el mapa interactivo a altura completa y el panel lateral derecho (`aside`) muestra el **Inspector de Sector** con scroll independiente.

```mermaid
flowchart LR
    TopBar["TopBar Fenrir (sky)"] --> Plan["Planear partida (datos estáticos)"]
    TopBar --> Save["Analizar partida (saves + diplomacia)"]
    Plan <--> Save
    Plan --> Map["GalaxyMapCanvas (HTML5 Canvas 2D top-down)"]
    Save --> Map
    Map -->|"Selección de sector"| Aside["Inspector de Sector (aside)"]
    Main["Electron Main / Dev Bridge"] <-->|"VFS + saxes"| X4[("X4 Install + Saves")]
    Main <-->|"Zod + escritura atómica"| OneDrive[("ArmaliWorkspace/fenrir/")]
```

- **TopBar**:
  - Identidad de la app: **Fenrir** (`data-hue="sky"`, icono `share-network`).
  - Dos pestañas de cambio instantáneo en cualquier momento:
    1. **Planear partida** (`database`)
    2. **Analizar partida** (`files`)
  - En `end`: indicador de estado de entorno (`Electron` / `Web Debug`).
- **Ribbon** (único lugar visible para los comandos principales, sin duplicarlos en cabeceras/pies de paneles):
  - En **Planear partida**:
    - *Datos*: **Refrescar datos** (re-indexa X4 → `static-universe.json`), **Configurar rutas** (diálogo de rutas de X4 y workspace OneDrive).
    - *Mapa*: **Encajar galaxia** (resetea pan/zoom), **Resaltar** (selector: ninguno / luz solar / materia prima concreta), **Tipos de conexión** (toggle para diferenciar visualmente Jump Gates, Accelerators y Superhighways).
    - *Workspace*: **Abrir carpeta** (abre `ArmaliWorkspace/fenrir/`).
  - En **Analizar partida**:
    - *Partida*: **Elegir partida** (abre diálogo con la lista automática de `<x4UserDataPath>/save/` y los resúmenes ya guardados en OneDrive), **Cargar archivo...** (selector manual de `.xml.gz` / `.xml`), **Reanalizar** (fuerza relectura del archivo origen de la partida activa).
    - *Vista*: **Color del mapa** (`Propietario` / `Diplomacia`) y **Facción** (selector con `Jugador` + todas las facciones conocidas, habilitado en modo Diplomacia).
    - *Mapa*: **Encajar galaxia**, **Resaltar**, **Tipos de conexión**.
- **Mapa de la galaxia (`GalaxyMapCanvas`, HTML5 Canvas 2D)**:
  - Vista estrictamente **top-down** (sin rotación ni inclinación).
  - Pan por arrastre de ratón y zoom suave con rueda centrado en el cursor, con `devicePixelRatio` para nitidez.
  - Clusters hexagonales con sub-hexágonos para sectores multi-sector (estética fiel al mapa in-game de X4), bordes/rellenos con el color oficial in-game de la facción propietaria (o gris neutro en sectores sin propietario), líneas de conexión entre sectores (diferenciables por tipo como opción) y nombres visibles en inglés con nivel de detalle adaptado al zoom.
  - Buscador rápido de sectores (`SearchField`, accesible con `Ctrl+F`) para filtrar y centrar la cámara en cualquier sector.
  - Leyenda compacta superpuesta en una esquina del mapa (facciones o tramos diplomáticos según el modo activo).
- **Inspector de Sector (`aside` derecho de `AppFrame`)**:
  - Con un sector seleccionado: nombre en inglés, cluster, facción propietaria (con muestra de color oficial + nombre, o Neutral), estado de disputa (en modo partida guardada), relación diplomática exacta respecto a la facción seleccionada (en modo Diplomacia), **luz solar (%)**, tabla/listado de **materias primas** (cantidades agregadas) y lista clicable de **sectores conectados** para navegar por el mapa.
  - Sin sector seleccionado: resumen del índice estático (sectores, clusters, extensiones habilitadas cargadas y fecha del último refresco) y, en modo Analizar partida, resumen de la partida cargada (nombre, fecha, tiempo jugado y estado de frescura respecto al archivo origen).
- **StatusBar**: modo activo, contadores (`N sectores · M facciones`), barra `Progress` durante el indexado estático o análisis de saves, fecha del último refresco y ruta del workspace.

### 3.2. Escala Diplomática (Modo Analizar partida)
Las relaciones internas de X4 en rango `[-1.0, +1.0]` se convierten a la escala in-game `[-30, +30]` y se muestran combinando **color + etiqueta + valor numérico** (cumpliendo la guía Nacre de que el color nunca comunica solo):

| Tramo (escala X4) | Etiqueta | Color en el mapa |
| :--- | :--- | :--- |
| Propietario = facción elegida | Propia facción | Azul destacado (`#4DA6FF`) |
| `≥ +20` | Aliado | Verde intenso (`#2ECC71`) |
| `+10` a `+19` | Amistoso | Verde suave (`#7DCEA0`) |
| `-9` a `+9` | Neutral | Gris/ámbar suave (`#9AA5B1`) |
| `-19` a `-10` | Hostil | Naranja (`#E67E22`) |
| `≤ -20` | Enemigo | Rojo intenso (`#E74C3C`) |
| Sector sin propietario | Sin propietario | Gris oscuro neutro diferenciado |

---

## 4. Fases de Implementación

Cada fase produce un incremento verificable tanto en modo navegador (`dev:fenrir:web`) como en Electron (`dev:fenrir`), con tests unitarios de la lógica de dominio y un commit al cierre de la fase.

### Fase 0 — Scaffolding de Fenrir, Configuración Local y Workspace OneDrive
- Crear `apps/fenrir` a partir de `apps/_template` (`@armali/fenrir`, `electron-builder.yml`, `vite.web.config.ts` en puerto `5175`) y registrar `dev:fenrir`, `dev:fenrir:web` y `dist:fenrir` en el `package.json` raíz.
- Implementar gestión de configuración local por máquina (`%APPDATA%\Armali.Local\fenrir.local.json`) para `x4InstallPath` y `x4UserDataPath`, con autodetección de rutas habituales en Windows y selectores nativos en Electron (más entrada manual en Web Debug).
- Definir esquemas `Zod` de configuración (`src/shared/config.ts`), inicializar `ArmaliWorkspace/fenrir/` (`config.yaml`, `saves/`) y activar `chokidar` (`watchSubpath: 'fenrir'`).
- Montar el esqueleto UI en Nacre: `AppFrame` (`data-hue="sky"`), `TopBar` con pestañas **Planear partida** y **Analizar partida**, `Ribbon`, `StatusBar` y diálogo de **Configurar rutas**.

### Fase 1 — Motor VFS de X4 (`.cat`/`.dat`, Archivos Sueltos y Parches `<diff>`)
- Implementar lector directo de pares `.cat`/`.dat` con índice en memoria y lectura parcial por rango de bytes sin extracción a disco.
- Implementar descubrimiento de extensiones (`extensions/*/content.xml`), cruce con `<x4UserDataPath>/content.xml` para filtrar las habilitadas y ordenación topológica por dependencias.
- Unificar capas `base` + `subst_##` + `ext_##` + archivos sueltos extraídos dentro de una interfaz `X4VirtualFileSystem` (preparada para conversiones globales).
- Implementar motor de parcheo XML RFC 5261 (`<diff>`: `add`, `replace`, `remove` sobre `@xmldom/xmldom` + `xpath`) con colección de advertencias no fatales.
- Pruebas unitarias con fixtures sintéticos cubriendo `.cat`/`.dat`, mods extraídos, sustituciones `subst_`, orden por dependencias y parches `<diff>` encadenados.

### Fase 2 — Indexador del Universo Estático y Persistencia en OneDrive
- Implementar resolución de localización inglesa (`t/0001-l044.xml` y respaldo `t/0001.xml`, tokens `{page,t}` recursivos y limpieza de comentarios `(...)`).
- Implementar extractores de:
  - Galaxia, clusters, sub-sectores, coordenadas `(x, z)` y conexiones (Jump Gates, Accelerators y Superhighways, incluyendo conexiones inicialmente inactivas).
  - Facciones y colores RGB oficiales (`factions.xml` + `colors.xml`) + relaciones diplomáticas base.
  - Propietario inicial (`mapdefaults.xml` + respaldo `god.xml`), luz solar y cantidades agregadas de materias primas por sector (`sectors.xml` + `region_definitions.xml` + `regionyields.xml`).
- Definir esquema `Zod` (`src/shared/universe.ts`), guardar/cargar `ArmaliWorkspace/fenrir/static-universe.json` de forma atómica (`@armali/storage`) y exponer handlers RPC (`fenrir:getStaticUniverse`, `fenrir:refreshStaticUniverse`) con eventos de progreso hacia el renderer.
- Pruebas unitarias del extractor completo sobre un mini-universo de prueba (incluyendo multi-sector, mod que añade/mueve sectores y puertas inactivas).

### Fase 3 — Mapa Interactivo de la Galaxia y Modo "Planear partida"
- Construir `GalaxyMapCanvas` (HTML5 Canvas 2D top-down con `devicePixelRatio`):
  - Trazado hexagonal de clusters y sub-hexágonos para sectores multi-sector con estética fiel al mapa in-game.
  - Pan con arrastre de ratón, zoom suave hacia el cursor (sin inclinación/rotación), comando **Encajar galaxia** y hit-testing preciso por polígono hexagonal.
  - Líneas de conexión entre sectores con opción en `Ribbon` para diferenciar visualmente Jump Gates, Accelerators, Superhighways y puertas inactivas.
  - Colores oficiales de facción de X4, estilo neutral para sectores sin propietario y etiquetas en inglés con LOD según zoom.
- Construir el **Inspector de Sector** en el `aside` derecho (nombre, cluster, propietario con color oficial, luz solar `%`, tabla de materias primas y conexiones clicables).
- Añadir buscador rápido de sectores (`Ctrl+F`) y resaltado opcional por luz solar o materia prima concreta desde el `Ribbon`, más leyenda compacta en el lienzo.

### Fase 4 — Analizador Streaming de Partidas Guardadas y Modo "Analizar partida"
- Implementar analizador streaming (`createReadStream` + `zlib.createGunzip` + `saxes`) para archivos `.xml.gz` y `.xml`, ejecutado en worker/flujo no bloqueante con reporte de progreso.
- Extraer metadatos (`<info>`), propietarios/disputa de sectores (`<universe>`) y matriz diplomática (`<factions>` con respaldo estático).
- Implementar listado automático de partidas en `<x4UserDataPath>/save/` + carga manual de archivo, y persistencia de resúmenes mínimos en `ArmaliWorkspace/fenrir/saves/<saveKey>.json` + `saves/index.json` con detección de cambios por huella y acción **Reanalizar**.
- Construir la vista **Analizar partida** reutilizando `GalaxyMapCanvas` y el **Inspector de Sector**:
  - Superposición de propietarios actuales y estado de disputa.
  - Conmutador **Propietario / Diplomacia** y selector de facción de referencia (incluyendo `Jugador`) en el `Ribbon`, aplicando la escala de colores diplomáticos, leyenda e información detallada de la relación en el inspector.
- Pruebas unitarias del parser streaming (`.xml` y `.xml.gz`), conversión a escala `-30..+30`, respaldo con datos estáticos y caché mínima en disco.

### Fase 5 — Pulido, Pruebas y Verificación Final
- Validación de rendimiento y precisión con una instalación real de X4: Foundations (DLCs + mods `.cat`/`.dat` y extraídos) y partidas guardadas reales.
- Refinamiento de estados vacíos, avisos ante rutas faltantes, datos estáticos sin indexar o desactualizados respecto a un save, y manejo amigable de errores de validación `Zod`.
- Ejecución completa de `pnpm typecheck`, `pnpm test`, `pnpm build`, pruebas manuales en `dev:fenrir:web` y `dev:fenrir`, y verificación del empaquetado Windows (`dist:fenrir`).

---

## 5. Fuera de Alcance (v1) y Futuras Iteraciones

- **Fuera de alcance en v1**:
  - Mostrar naves o estaciones sobre el mapa.
  - Mostrar niveles de carga, mercancía o suministros de estaciones.
  - Mostrar precios o información comercial.
  - Conexión en tiempo real con el juego en ejecución.
  - Selector manual en la UI para activar o desactivar extensiones.
- **Posibles evoluciones (v2+)**:
  - Análisis de estaciones, flotas y economía a partir de partidas guardadas.
  - Comparativa entre dos resúmenes de partida para ver cambios territoriales y diplomáticos a lo largo del tiempo.
  - Cálculo de rutas óptimas entre sectores y filtros avanzados por combinación de recursos y facción.
