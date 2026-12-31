import type { MarkdownCommand, MarkdownController, RibbonCommand, RibbonTab } from '@armali/ui';

export interface MarkdownDocumentRibbonOptions {
  hasDocument: boolean;
  reading: boolean;
  isDirty: boolean;
  isSaving: boolean;
  onSetReading: (reading: boolean) => void;
  onSave: () => void;
}

/**
 * Reusable Ribbon groups for Reading/Editing mode and explicit Saving.
 */
export function buildMarkdownCoreGroups(
  options: MarkdownDocumentRibbonOptions,
): RibbonTab['groups'] {
  const { hasDocument, reading, isDirty, isSaving, onSetReading, onSave } = options;

  return [
    {
      id: 'md-document',
      label: 'Documento',
      items: [
        {
          label: isSaving ? 'Guardando…' : 'Guardar',
          icon: 'cloud-check',
          hue: 'mint',
          shortcut: 'Ctrl+S',
          disabled: !hasDocument || !isDirty || isSaving,
          onSelect: onSave,
        },
      ],
    },
    {
      id: 'md-mode',
      label: 'Vista',
      items: [
        {
          label: 'Lectura',
          icon: 'book-open-text',
          hue: 'sky',
          disabled: !hasDocument,
          pressed: hasDocument && reading,
          onSelect: () => onSetReading(true),
        },
        {
          label: 'Edición',
          icon: 'pencil-simple',
          hue: 'mint',
          disabled: !hasDocument,
          pressed: hasDocument && !reading,
          onSelect: () => onSetReading(false),
        },
      ],
    },
  ];
}

/**
 * Reusable Spanish Ribbon groups for formatting Markdown with Nacre's MarkdownController.
 */
export function buildMarkdownFormatGroups(
  editor: MarkdownController,
  options: { disabled: boolean },
): RibbonTab['groups'] {
  const { disabled } = options;
  const s = disabled ? ({} as Partial<MarkdownController['state']>) : editor.state;

  const cmd = (
    label: string,
    icon: string,
    command: MarkdownCommand,
    arg?: string | number,
    pressed?: boolean,
    extra?: Partial<RibbonCommand>,
  ): RibbonCommand => ({
    label,
    icon,
    disabled,
    pressed: pressed === undefined ? undefined : Boolean(pressed),
    onSelect: () => editor.run(command, arg),
    ...extra,
  });

  const headingItem = (level: number, label: string, icon: string) => ({
    label,
    icon,
    radio: true,
    checked: (s.heading ?? 0) === level,
    onSelect: () => editor.run('heading', level),
  });

  return [
    {
      id: 'md-history',
      label: 'Historial',
      items: [
        {
          kind: 'stack',
          items: [
            cmd('Deshacer', 'arrow-u-up-left', 'undo', undefined, undefined, {
              shortcut: 'Ctrl+Z',
            }),
            cmd('Rehacer', 'arrow-u-up-right', 'redo', undefined, undefined, {
              shortcut: 'Ctrl+Y',
            }),
          ],
        },
      ],
    },
    {
      id: 'md-text',
      label: 'Texto',
      items: [
        {
          label: 'Encabezado',
          icon: 'text-h',
          hue: 'iris',
          disabled,
          pressed: Boolean(s.heading),
          menu: [
            headingItem(1, 'Título 1', 'text-h-one'),
            headingItem(2, 'Título 2', 'text-h-two'),
            headingItem(3, 'Título 3', 'text-h-three'),
            { type: 'separator' },
            headingItem(0, 'Texto normal', 'text-t'),
          ],
        },
        {
          kind: 'stack',
          items: [
            cmd('Negrita', 'text-b', 'bold', undefined, s.bold, { shortcut: 'Ctrl+B' }),
            cmd('Cursiva', 'text-italic', 'italic', undefined, s.italic, { shortcut: 'Ctrl+I' }),
            cmd('Tachado', 'text-strikethrough', 'strike', undefined, s.strike),
          ],
        },
      ],
    },
    {
      id: 'md-paragraph',
      label: 'Párrafo',
      items: [
        {
          kind: 'stack',
          items: [
            cmd('Viñetas', 'list-bullets', 'list', 'ul', s.list === 'ul'),
            cmd('Numerada', 'list-numbers', 'list', 'ol', s.list === 'ol'),
            cmd('Tareas', 'list-checks', 'list', 'task', s.list === 'task'),
          ],
        },
        {
          kind: 'stack',
          items: [
            cmd('Cita', 'quotes', 'quote', undefined, s.quote),
            cmd('Código', 'code', 'code', undefined, s.code),
            cmd('Bloque', 'code-block', 'codeBlock'),
          ],
        },
      ],
    },
    {
      id: 'md-insert',
      label: 'Insertar',
      items: [
        {
          label: 'Tabla',
          icon: 'table',
          hue: 'mint',
          disabled: disabled || Boolean(s.table),
          menu: [2, 3, 4, 5].map((cols) => ({
            label: `${cols} columnas`,
            icon: 'columns',
            onSelect: () => editor.run('newTable', cols),
          })),
        },
        cmd('Enlace', 'link', 'link', undefined, undefined, { hue: 'sky', shortcut: 'Ctrl+K' }),
        {
          kind: 'stack',
          items: [
            cmd('Imagen', 'image', 'image'),
            cmd('Separador', 'minus', 'rule'),
          ],
        },
      ],
    },
  ];
}

/**
 * Contextual Ribbon tab shown when the caret is inside a Markdown table during editing.
 */
export function buildMarkdownTableTab(
  editor: MarkdownController,
  options: { disabled: boolean },
): RibbonTab | null {
  if (options.disabled || !editor.state.table) return null;
  const s = editor.state;

  const cmd = (
    label: string,
    icon: string,
    command: MarkdownCommand,
    arg?: string | number,
    extra?: Partial<RibbonCommand>,
  ): RibbonCommand => ({
    label,
    icon,
    onSelect: () => editor.run(command, arg),
    ...extra,
  });

  return {
    id: 'md-table',
    label: 'Tabla',
    hue: 'mint',
    contextual: true,
    groups: [
      {
        id: 'md-table-add',
        label: 'Añadir',
        items: [
          cmd('Fila debajo', 'rows-plus-bottom', 'table', 'row', { hue: 'mint' }),
          cmd('Columna derecha', 'columns-plus-right', 'table', 'column', { hue: 'mint' }),
        ],
      },
      {
        id: 'md-table-align',
        label: 'Alinear columna',
        items: [
          {
            kind: 'stack',
            items: [
              cmd('Izquierda', 'text-align-left', 'align', 'left', {
                pressed: s.tableAlign === 'left',
              }),
              cmd('Centro', 'text-align-center', 'align', 'center', {
                pressed: s.tableAlign === 'center',
              }),
              cmd('Derecha', 'text-align-right', 'align', 'right', {
                pressed: s.tableAlign === 'right',
              }),
            ],
          },
        ],
      },
      {
        id: 'md-table-tidy',
        label: 'Formato',
        items: [cmd('Alinear columnas', 'broom', 'table', 'tidy', { hue: 'butter' })],
      },
      {
        id: 'md-table-remove',
        label: 'Eliminar',
        items: [
          {
            kind: 'stack',
            items: [
              cmd('Fila', 'trash', 'table', 'deleteRow', {
                hue: 'coral',
                disabled: Boolean(s.tableHead),
              }),
              cmd('Columna', 'trash', 'table', 'deleteColumn', { hue: 'coral' }),
            ],
          },
        ],
      },
    ],
  };
}
