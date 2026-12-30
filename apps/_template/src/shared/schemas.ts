import { z } from 'zod';

export const SampleNoteSchema = z.object({
  title: z.string().min(1),
  body: z.string().default(''),
  updatedAt: z.string(),
});

export type SampleNote = z.infer<typeof SampleNoteSchema>;
