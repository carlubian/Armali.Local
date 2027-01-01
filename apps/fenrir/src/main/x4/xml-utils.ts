import type { Document, Element } from '@xmldom/xmldom';

const ELEMENT_NODE = 1;

export function getElementChildren(parent: Element | Document | null | undefined): Element[] {
  if (!parent) return [];
  const result: Element[] = [];
  for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType === ELEMENT_NODE) {
      result.push(child as Element);
    }
  }
  return result;
}

export function getChildElementsByTag(parent: Element | null | undefined, tagName: string): Element[] {
  if (!parent) return [];
  const target = tagName.toLowerCase();
  const result: Element[] = [];
  for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType === ELEMENT_NODE && (child as Element).tagName.toLowerCase() === target) {
      result.push(child as Element);
    }
  }
  return result;
}

export function findFirstChildByTag(parent: Element | null | undefined, tagName: string): Element | null {
  if (!parent) return null;
  const target = tagName.toLowerCase();
  for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType === ELEMENT_NODE && (child as Element).tagName.toLowerCase() === target) {
      return child as Element;
    }
  }
  return null;
}

export function getAllElementsByTag(root: Document | Element | null | undefined, tagName: string): Element[] {
  if (!root) return [];
  const target = tagName.toLowerCase();
  const result: Element[] = [];
  const stack: Element[] = [];

  if ('documentElement' in root && root.documentElement) {
    stack.push(root.documentElement);
  } else if ('nodeType' in root && root.nodeType === ELEMENT_NODE) {
    stack.push(root as Element);
  }

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.tagName.toLowerCase() === target) {
      result.push(current);
    }
    const children = getElementChildren(current);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]!);
    }
  }

  return result;
}

export function getAttr(element: Element | null | undefined, name: string): string | null {
  if (!element) return null;
  const val = element.getAttribute(name);
  if (val === null || val === undefined || val === '') {
    return null;
  }
  return val;
}

export function getNumberAttr(
  element: Element | null | undefined,
  name: string,
  fallback = 0,
): number {
  const raw = getAttr(element, name);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseBoolAttr(
  element: Element | null | undefined,
  name: string,
  fallback: boolean,
): boolean {
  const raw = getAttr(element, name)?.trim().toLowerCase();
  if (!raw) return fallback;
  if (raw === 'true' || raw === '1' || raw === 'yes') return true;
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  return fallback;
}

export function readPosition2D(parent: Element | null | undefined): { x: number; z: number } {
  if (!parent) return { x: 0, z: 0 };
  const offset = findFirstChildByTag(parent, 'offset');
  const pos = findFirstChildByTag(offset ?? parent, 'position');
  if (!pos) return { x: 0, z: 0 };
  return {
    x: getNumberAttr(pos, 'x', 0),
    z: getNumberAttr(pos, 'z', 0),
  };
}
