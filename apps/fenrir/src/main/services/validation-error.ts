import { StorageValidationError } from '@armali/storage';
import { ZodError, type ZodIssue } from 'zod';

const MAX_DISPLAYED_ISSUES = 3;

function formatSingleIssue(issue: ZodIssue): string {
  const pathText = issue.path.length > 0 ? issue.path.join('.') : 'raíz';
  return `${pathText}: ${issue.message}`;
}

function summarizeIssues(issues: ZodIssue[]): string {
  if (issues.length === 0) return 'formato no válido';
  const shown = issues.slice(0, MAX_DISPLAYED_ISSUES).map(formatSingleIssue);
  const remaining = issues.length - shown.length;
  return remaining > 0 ? `${shown.join('; ')} (+${remaining} más)` : shown.join('; ');
}

/**
 * Formats Zod, `@armali/storage`, JSON, and YAML validation errors into a concise,
 * user-friendly Spanish message suitable for UI banners and dialogs.
 */
export function formatValidationError(
  fileLabel: string,
  error: unknown,
  recoveryHint?: string,
): string {
  const suffix = recoveryHint ? ` ${recoveryHint}` : '';

  if (error instanceof StorageValidationError) {
    return `El archivo ${fileLabel} tiene un formato inválido (${summarizeIssues(error.issues)}).${suffix}`;
  }

  if (error instanceof ZodError) {
    return `El archivo ${fileLabel} no cumple el esquema esperado (${summarizeIssues(error.issues)}).${suffix}`;
  }

  if (error instanceof SyntaxError) {
    return `El archivo ${fileLabel} contiene JSON inválido (${error.message}).${suffix}`;
  }

  if (error instanceof Error) {
    if (error.name === 'YAMLParseError' || error.name === 'YAMLWarning') {
      const firstLine = error.message.split(/\r?\n/)[0] ?? error.message;
      return `El archivo ${fileLabel} contiene YAML inválido (${firstLine}).${suffix}`;
    }
    return `No se pudo leer ${fileLabel}: ${error.message}.${suffix}`;
  }

  return `No se pudo leer ${fileLabel}: ${String(error)}.${suffix}`;
}
