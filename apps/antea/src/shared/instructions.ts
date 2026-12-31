import { z } from 'zod';
import {
  CreateProjectDocFileInputSchema,
  CreateProjectDocFolderInputSchema,
  DeleteProjectDocEntryInputSchema,
  PasteProjectDocEntryInputSchema,
  ProjectRefSchema,
  ReadProjectDocInputSchema,
  RenameProjectDocEntryInputSchema,
  WriteProjectDocInputSchema,
  type DocTreeNode,
} from './documents.js';

export const INSTRUCTION_SCOPES = ['global', 'program', 'axis'] as const;

export const InstructionScopeSchema = z.enum(INSTRUCTION_SCOPES);
export type InstructionScope = z.infer<typeof InstructionScopeSchema>;

export interface InstructionScopeInfo {
  scope: InstructionScope;
  /** Relative POSIX path from `ArmaliWorkspace/antea/proyectos/` */
  relativePath: string;
  exists: boolean;
  updatedAt: string | null;
}

export interface ProjectInstructionsSnapshot {
  scopes: {
    global: InstructionScopeInfo;
    program: InstructionScopeInfo;
    axis: InstructionScopeInfo;
  };
  agentTree: DocTreeNode[];
}

export interface InstructionFileContent {
  scope: InstructionScope;
  relativePath: string;
  name: string;
  content: string;
  updatedAt: string | null;
  exists: boolean;
}

// --- RPC Contracts ---

export const GetProjectInstructionsOverviewInputSchema = ProjectRefSchema;
export type GetProjectInstructionsOverviewInput = z.input<
  typeof GetProjectInstructionsOverviewInputSchema
>;

export const ReadInstructionScopeInputSchema = ProjectRefSchema.extend({
  scope: InstructionScopeSchema,
});
export type ReadInstructionScopeInput = z.input<typeof ReadInstructionScopeInputSchema>;

export const WriteInstructionScopeInputSchema = ProjectRefSchema.extend({
  scope: InstructionScopeSchema,
  content: z.string(),
});
export type WriteInstructionScopeInput = z.input<typeof WriteInstructionScopeInputSchema>;

export const ReadAgentDocInputSchema = ReadProjectDocInputSchema;
export type ReadAgentDocInput = z.input<typeof ReadAgentDocInputSchema>;

export const WriteAgentDocInputSchema = WriteProjectDocInputSchema;
export type WriteAgentDocInput = z.input<typeof WriteAgentDocInputSchema>;

export const CreateAgentDocFileInputSchema = CreateProjectDocFileInputSchema;
export type CreateAgentDocFileInput = z.input<typeof CreateAgentDocFileInputSchema>;

export const CreateAgentDocFolderInputSchema = CreateProjectDocFolderInputSchema;
export type CreateAgentDocFolderInput = z.input<typeof CreateAgentDocFolderInputSchema>;

export const RenameAgentDocEntryInputSchema = RenameProjectDocEntryInputSchema;
export type RenameAgentDocEntryInput = z.input<typeof RenameAgentDocEntryInputSchema>;

export const DeleteAgentDocEntryInputSchema = DeleteProjectDocEntryInputSchema;
export type DeleteAgentDocEntryInput = z.input<typeof DeleteAgentDocEntryInputSchema>;

export const PasteAgentDocEntryInputSchema = PasteProjectDocEntryInputSchema;
export type PasteAgentDocEntryInput = z.input<typeof PasteAgentDocEntryInputSchema>;
