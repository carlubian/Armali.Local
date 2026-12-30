import matter from 'gray-matter';
import YAML from 'yaml';
import { z } from 'zod';
import { atomicWriteFile, readTextFile } from '@armali/workspace';

export class StorageValidationError extends Error {
  readonly filePath: string;
  readonly issues: z.ZodIssue[];

  constructor(filePath: string, issues: z.ZodIssue[]) {
    const summary = issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ');
    super(`Validation failed for ${filePath}: ${summary}`);
    this.name = 'StorageValidationError';
    this.filePath = filePath;
    this.issues = issues;
  }
}

function parseWithSchema<T>(
  filePath: string,
  data: unknown,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new StorageValidationError(filePath, result.error.issues);
  }
  return result.data;
}

export async function readJsonFile<T>(
  filePath: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<T> {
  const raw = await readTextFile(filePath);
  const parsed = JSON.parse(raw) as unknown;
  return parseWithSchema(filePath, parsed, schema);
}

export async function writeJsonFile<T>(
  filePath: string,
  data: T,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<void> {
  const validated = parseWithSchema(filePath, data, schema);
  await atomicWriteFile(filePath, `${JSON.stringify(validated, null, 2)}\n`);
}

export async function readYamlFile<T>(
  filePath: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<T> {
  const raw = await readTextFile(filePath);
  const parsed = YAML.parse(raw) as unknown;
  return parseWithSchema(filePath, parsed, schema);
}

export async function writeYamlFile<T>(
  filePath: string,
  data: T,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<void> {
  const validated = parseWithSchema(filePath, data, schema);
  await atomicWriteFile(filePath, YAML.stringify(validated));
}

export interface MarkdownDocument<TFrontmatter> {
  frontmatter: TFrontmatter;
  content: string;
}

export async function readMarkdownFile<T>(
  filePath: string,
  frontmatterSchema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<MarkdownDocument<T>> {
  const raw = await readTextFile(filePath);
  const parsed = matter(raw);
  const frontmatter = parseWithSchema(filePath, parsed.data, frontmatterSchema);
  return {
    frontmatter,
    content: parsed.content.trimStart(),
  };
}

export async function writeMarkdownFile<T extends Record<string, unknown>>(
  filePath: string,
  frontmatter: T,
  content: string,
  frontmatterSchema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<void> {
  const validated = parseWithSchema(filePath, frontmatter, frontmatterSchema);
  const serialized = matter.stringify(content, validated);
  await atomicWriteFile(filePath, serialized);
}
