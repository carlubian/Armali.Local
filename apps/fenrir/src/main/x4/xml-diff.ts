import {
  DOMParser,
  XMLSerializer,
  type Attr,
  type Document,
  type Element,
  type Node,
} from '@xmldom/xmldom';
import xpath from 'xpath';
import type { X4VfsWarning } from '../../shared/vfs.js';

const ELEMENT_NODE = 1;
const ATTRIBUTE_NODE = 2;
const TEXT_NODE = 3;

export interface ParseXmlResult {
  document: Document;
  errors: string[];
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Parses an XML string using `@xmldom/xmldom` while collecting parser warnings/errors
 * instead of printing to stderr.
 */
export function parseXml(xmlText: string): ParseXmlResult {
  const errors: string[] = [];
  const parser = new DOMParser({
    onError: (level: string, msg: string) => {
      if (level === 'error' || level === 'fatalError') {
        errors.push(`${level}: ${msg}`);
      }
    },
  });

  const document = parser.parseFromString(stripBom(xmlText), 'application/xml');
  return { document, errors };
}

export function serializeXml(doc: Document): string {
  return new XMLSerializer().serializeToString(doc);
}

/**
 * Returns true if the parsed XML document has `<diff>` as its root element (RFC 5261 / X4 patch).
 */
export function isXmlDiffDocument(doc: Document): boolean {
  return doc.documentElement?.tagName.toLowerCase() === 'diff';
}

export interface ApplyXmlDiffContext {
  source?: string;
  targetPath?: string;
}

export interface ApplyXmlDiffResult {
  appliedCount: number;
  warnings: X4VfsWarning[];
}

function getElementChildren(parent: Element): Element[] {
  const result: Element[] = [];
  for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType === ELEMENT_NODE) {
      result.push(child as Element);
    }
  }
  return result;
}

/**
 * Extracts meaningful child nodes from an `<add>` or `<replace>` operation element.
 * When element children exist, pure-whitespace indentation text nodes are skipped so
 * formatting whitespace in the diff file does not pollute the target DOM.
 */
function getOperationPayloadNodes(opElement: Element): Node[] {
  const rawChildren: Node[] = [];
  let hasElementChild = false;

  for (let child = opElement.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType === ELEMENT_NODE) {
      hasElementChild = true;
    }
    rawChildren.push(child);
  }

  if (!hasElementChild) {
    return rawChildren;
  }

  return rawChildren.filter((node) => {
    if (node.nodeType === TEXT_NODE) {
      return (node.nodeValue ?? '').trim().length > 0;
    }
    return true;
  });
}

function selectNodes(
  selector: string,
  targetDoc: Document,
  context: ApplyXmlDiffContext,
  warnings: X4VfsWarning[],
): Node[] {
  try {
    const selected = xpath.select(selector, targetDoc as unknown as globalThis.Node);
    if (!Array.isArray(selected) || selected.length === 0) {
      warnings.push({
        code: 'DIFF_SEL_NOT_FOUND',
        message: `El selector XPath "${selector}" no coincidió con ningún nodo.`,
        source: context.source,
        targetPath: context.targetPath,
        selector,
      });
      return [];
    }
    return selected as unknown as Node[];
  } catch (error) {
    warnings.push({
      code: 'DIFF_INVALID_XPATH',
      message: `Error evaluando selector XPath "${selector}": ${error instanceof Error ? error.message : String(error)}`,
      source: context.source,
      targetPath: context.targetPath,
      selector,
    });
    return [];
  }
}

/**
 * Applies an RFC 5261 `<diff>` patch document (`<add>`, `<replace>`, `<remove>`) in-place
 * onto `targetDoc`. Non-matching selectors or invalid operations produce warnings without
 * aborting the remaining operations.
 */
export function applyXmlDiff(
  targetDoc: Document,
  diffDoc: Document,
  context: ApplyXmlDiffContext = {},
): ApplyXmlDiffResult {
  const warnings: X4VfsWarning[] = [];
  let appliedCount = 0;

  const root = diffDoc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'diff') {
    warnings.push({
      code: 'DIFF_INVALID_ROOT',
      message: 'El documento de parche no tiene un elemento raíz <diff>.',
      source: context.source,
      targetPath: context.targetPath,
    });
    return { appliedCount, warnings };
  }

  const operations = getElementChildren(root);

  for (const opEl of operations) {
    const opName = opEl.tagName.toLowerCase();
    const sel = opEl.getAttribute('sel')?.trim();

    if (!sel) {
      warnings.push({
        code: 'DIFF_MISSING_SEL',
        message: `Operación <${opName}> sin atributo "sel".`,
        source: context.source,
        targetPath: context.targetPath,
      });
      continue;
    }

    const targets = selectNodes(sel, targetDoc, context, warnings);
    if (targets.length === 0) {
      continue;
    }

    if (opName === 'add') {
      const typeAttr = opEl.getAttribute('type')?.trim() ?? '';
      const posAttr = (opEl.getAttribute('pos')?.trim() || 'append').toLowerCase();

      if (typeAttr.startsWith('@')) {
        const attrName = typeAttr.slice(1);
        const attrValue = opEl.textContent ?? '';
        for (const target of targets) {
          if (target.nodeType === ELEMENT_NODE) {
            (target as Element).setAttribute(attrName, attrValue);
            appliedCount++;
          } else {
            warnings.push({
              code: 'DIFF_INVALID_TARGET',
              message: `No se puede añadir el atributo "${attrName}" a un nodo que no es elemento.`,
              source: context.source,
              targetPath: context.targetPath,
              selector: sel,
            });
          }
        }
        continue;
      }

      const payload = getOperationPayloadNodes(opEl);
      for (const target of targets) {
        if (posAttr === 'append') {
          for (const node of payload) {
            target.appendChild(targetDoc.importNode(node, true));
          }
          appliedCount++;
        } else if (posAttr === 'prepend') {
          const anchor = target.firstChild;
          for (const node of payload) {
            target.insertBefore(targetDoc.importNode(node, true), anchor);
          }
          appliedCount++;
        } else if (posAttr === 'before') {
          const parent = target.parentNode;
          if (!parent) {
            warnings.push({
              code: 'DIFF_NO_PARENT',
              message: `El nodo seleccionado por "${sel}" no tiene padre para pos="before".`,
              source: context.source,
              targetPath: context.targetPath,
              selector: sel,
            });
            continue;
          }
          for (const node of payload) {
            parent.insertBefore(targetDoc.importNode(node, true), target);
          }
          appliedCount++;
        } else if (posAttr === 'after') {
          const parent = target.parentNode;
          if (!parent) {
            warnings.push({
              code: 'DIFF_NO_PARENT',
              message: `El nodo seleccionado por "${sel}" no tiene padre para pos="after".`,
              source: context.source,
              targetPath: context.targetPath,
              selector: sel,
            });
            continue;
          }
          const anchor = target.nextSibling;
          for (const node of payload) {
            parent.insertBefore(targetDoc.importNode(node, true), anchor);
          }
          appliedCount++;
        } else {
          warnings.push({
            code: 'DIFF_UNKNOWN_POS',
            message: `Valor de pos="${posAttr}" no soportado en <add>.`,
            source: context.source,
            targetPath: context.targetPath,
            selector: sel,
          });
        }
      }
    } else if (opName === 'replace') {
      const payload = getOperationPayloadNodes(opEl);

      for (const target of targets) {
        if (target.nodeType === ATTRIBUTE_NODE) {
          const attr = target as Attr;
          const owner = attr.ownerElement;
          if (owner) {
            owner.setAttribute(attr.name, opEl.textContent ?? '');
            appliedCount++;
          }
          continue;
        }

        const parent = target.parentNode;
        if (!parent) {
          warnings.push({
            code: 'DIFF_NO_PARENT',
            message: `El nodo seleccionado por "${sel}" no tiene padre para <replace>.`,
            source: context.source,
            targetPath: context.targetPath,
            selector: sel,
          });
          continue;
        }

        if (target === targetDoc.documentElement) {
          const replacementEl = payload.find((n) => n.nodeType === ELEMENT_NODE);
          if (replacementEl) {
            targetDoc.replaceChild(targetDoc.importNode(replacementEl, true), target);
            appliedCount++;
          } else {
            warnings.push({
              code: 'DIFF_INVALID_ROOT_REPLACE',
              message: `<replace> sobre el elemento raíz requiere un elemento hijo de reemplazo.`,
              source: context.source,
              targetPath: context.targetPath,
              selector: sel,
            });
          }
          continue;
        }

        for (const node of payload) {
          parent.insertBefore(targetDoc.importNode(node, true), target);
        }
        parent.removeChild(target);
        appliedCount++;
      }
    } else if (opName === 'remove') {
      for (const target of targets) {
        if (target.nodeType === ATTRIBUTE_NODE) {
          const attr = target as Attr;
          const owner = attr.ownerElement;
          if (owner) {
            owner.removeAttribute(attr.name);
            appliedCount++;
          }
          continue;
        }

        const parent = target.parentNode;
        if (parent) {
          parent.removeChild(target);
          appliedCount++;
        }
      }
    } else {
      warnings.push({
        code: 'DIFF_UNKNOWN_OP',
        message: `Operación <${opName}> no reconocida dentro de <diff>.`,
        source: context.source,
        targetPath: context.targetPath,
        selector: sel,
      });
    }
  }

  return { appliedCount, warnings };
}
