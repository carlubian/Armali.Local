import crypto from 'node:crypto';
import { fileExists, resolveWorkspacePath } from '@armali/workspace';
import { readYamlFile, writeYamlFile } from '@armali/storage';
import { RISKS_FILE_NAME } from '../../shared/proyectos.js';
import {
  CreateRiskInputSchema,
  DeleteRiskInputSchema,
  ListRisksInputSchema,
  RiskItemSchema,
  RisksFileSchema,
  UpdateRiskInputSchema,
  UpdateRiskMitigationPlanInputSchema,
  createEmptyRisksFile,
  type DeleteRiskResult,
  type RiskItem,
  type RiskMutationResult,
  type RisksFile,
} from '../../shared/risks.js';

function resolveProjectDir(
  projectsDir: string,
  programId: string,
  axisId: string,
  folderName: string,
): string {
  return resolveWorkspacePath(projectsDir, programId, axisId, folderName);
}

async function resolveProjectRisksPath(
  projectsDir: string,
  programId: string,
  axisId: string,
  folderName: string,
): Promise<string> {
  const projectDir = resolveProjectDir(projectsDir, programId, axisId, folderName);
  if (!(await fileExists(projectDir))) {
    throw new Error(
      `No se encontró la carpeta del proyecto "${programId}/${axisId}/${folderName}".`,
    );
  }
  return resolveWorkspacePath(projectDir, RISKS_FILE_NAME);
}

export async function readRisksFile(risksPath: string): Promise<RisksFile> {
  if (!(await fileExists(risksPath))) {
    return createEmptyRisksFile();
  }
  return readYamlFile(risksPath, RisksFileSchema);
}

export async function writeRisksFile(risksPath: string, file: RisksFile): Promise<void> {
  await writeYamlFile(risksPath, file, RisksFileSchema);
}

export async function listProjectRisks(projectsDir: string, rawInput: unknown): Promise<RisksFile> {
  const input = ListRisksInputSchema.parse(rawInput);
  const risksPath = await resolveProjectRisksPath(
    projectsDir,
    input.programId,
    input.axisId,
    input.folderName,
  );
  return readRisksFile(risksPath);
}

export async function createProjectRisk(
  projectsDir: string,
  rawInput: unknown,
): Promise<RiskMutationResult> {
  const input = CreateRiskInputSchema.parse(rawInput);
  const risksPath = await resolveProjectRisksPath(
    projectsDir,
    input.programId,
    input.axisId,
    input.folderName,
  );
  const current = await readRisksFile(risksPath);
  const now = new Date().toISOString();

  const risk: RiskItem = RiskItemSchema.parse({
    id: crypto.randomUUID(),
    title: input.title,
    category: input.category,
    probability: input.probability,
    severity: input.severity,
    mitigation: input.mitigation,
    mitigationPlan: input.mitigationPlan ?? '',
    createdAt: now,
    updatedAt: now,
  });

  const nextFile: RisksFile = RisksFileSchema.parse({
    ...current,
    risks: [...current.risks, risk],
  });

  await writeRisksFile(risksPath, nextFile);
  return { file: nextFile, risk };
}

export async function updateProjectRisk(
  projectsDir: string,
  rawInput: unknown,
): Promise<RiskMutationResult> {
  const input = UpdateRiskInputSchema.parse(rawInput);
  const risksPath = await resolveProjectRisksPath(
    projectsDir,
    input.programId,
    input.axisId,
    input.folderName,
  );
  const current = await readRisksFile(risksPath);
  const existing = current.risks.find((item) => item.id === input.id);
  if (!existing) {
    throw new Error(`No se encontró el riesgo con identificador "${input.id}".`);
  }

  const now = new Date().toISOString();
  const updated: RiskItem = RiskItemSchema.parse({
    ...existing,
    title: input.title,
    category: input.category,
    probability: input.probability,
    severity: input.severity,
    mitigation: input.mitigation,
    mitigationPlan:
      input.mitigationPlan !== undefined ? input.mitigationPlan : existing.mitigationPlan,
    updatedAt: now,
  });

  const nextFile: RisksFile = RisksFileSchema.parse({
    ...current,
    risks: current.risks.map((item) => (item.id === input.id ? updated : item)),
  });

  await writeRisksFile(risksPath, nextFile);
  return { file: nextFile, risk: updated };
}

export async function updateProjectRiskMitigationPlan(
  projectsDir: string,
  rawInput: unknown,
): Promise<RiskMutationResult> {
  const input = UpdateRiskMitigationPlanInputSchema.parse(rawInput);
  const risksPath = await resolveProjectRisksPath(
    projectsDir,
    input.programId,
    input.axisId,
    input.folderName,
  );
  const current = await readRisksFile(risksPath);
  const existing = current.risks.find((item) => item.id === input.id);
  if (!existing) {
    throw new Error(`No se encontró el riesgo con identificador "${input.id}".`);
  }

  const now = new Date().toISOString();
  const updated: RiskItem = RiskItemSchema.parse({
    ...existing,
    mitigationPlan: input.mitigationPlan,
    updatedAt: now,
  });

  const nextFile: RisksFile = RisksFileSchema.parse({
    ...current,
    risks: current.risks.map((item) => (item.id === input.id ? updated : item)),
  });

  await writeRisksFile(risksPath, nextFile);
  return { file: nextFile, risk: updated };
}

export async function deleteProjectRisk(
  projectsDir: string,
  rawInput: unknown,
): Promise<DeleteRiskResult> {
  const input = DeleteRiskInputSchema.parse(rawInput);
  const risksPath = await resolveProjectRisksPath(
    projectsDir,
    input.programId,
    input.axisId,
    input.folderName,
  );
  const current = await readRisksFile(risksPath);
  if (!current.risks.some((item) => item.id === input.id)) {
    throw new Error(`No se encontró el riesgo con identificador "${input.id}".`);
  }

  const nextFile: RisksFile = RisksFileSchema.parse({
    ...current,
    risks: current.risks.filter((item) => item.id !== input.id),
  });

  await writeRisksFile(risksPath, nextFile);
  return { file: nextFile, deletedId: input.id };
}
