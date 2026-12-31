import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { RISKS_FILE_NAME } from '../../shared/proyectos.js';
import {
  RISK_CATEGORIES,
  RisksFileSchema,
  calculateRiskLevel,
  getRiskSeverityBand,
} from '../../shared/risks.js';
import {
  createProjectRisk,
  deleteProjectRisk,
  listProjectRisks,
  updateProjectRisk,
  updateProjectRiskMitigationPlan,
} from './risks-fs.js';

describe('risks domain helpers and schema', () => {
  it('exposes the 9 fixed risk categories', () => {
    assert.deepEqual(RISK_CATEGORIES, [
      'Económico',
      'Legal',
      'Temporal',
      'Comodidad',
      'Social',
      'Laboral',
      'Sanitario',
      'Estructural',
      'Otros',
    ]);
  });

  it('calculates risk level and classifies severity bands accurately', () => {
    assert.equal(calculateRiskLevel({ probability: 1, severity: 1, mitigation: 1 }), 1);
    assert.equal(calculateRiskLevel({ probability: 2, severity: 3, mitigation: 4 }), 24);
    assert.equal(calculateRiskLevel({ probability: 5, severity: 5, mitigation: 1 }), 25);
    assert.equal(calculateRiskLevel({ probability: 3, severity: 4, mitigation: 5 }), 60);
    assert.equal(calculateRiskLevel({ probability: 5, severity: 5, mitigation: 5 }), 125);

    assert.equal(getRiskSeverityBand(1), 'low');
    assert.equal(getRiskSeverityBand(24), 'low');
    assert.equal(getRiskSeverityBand(25), 'medium');
    assert.equal(getRiskSeverityBand(59), 'medium');
    assert.equal(getRiskSeverityBand(60), 'high');
    assert.equal(getRiskSeverityBand(125), 'high');
  });

  it('rejects invalid categories, out-of-range scores, and duplicate IDs', () => {
    assert.throws(() =>
      RisksFileSchema.parse({
        version: 1,
        risks: [
          {
            id: 'r1',
            title: 'Riesgo inválido',
            category: 'Desconocida',
            probability: 3,
            severity: 3,
            mitigation: 3,
            mitigationPlan: '',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    );

    assert.throws(() =>
      RisksFileSchema.parse({
        version: 1,
        risks: [
          {
            id: 'r1',
            title: 'Puntuación fuera de rango',
            category: 'Económico',
            probability: 6,
            severity: 2,
            mitigation: 2,
            mitigationPlan: '',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    );

    assert.throws(() =>
      RisksFileSchema.parse({
        version: 1,
        risks: [
          {
            id: 'dup',
            title: 'Primero',
            category: 'Legal',
            probability: 2,
            severity: 2,
            mitigation: 2,
            mitigationPlan: '',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'dup',
            title: 'Segundo',
            category: 'Temporal',
            probability: 3,
            severity: 3,
            mitigation: 3,
            mitigationPlan: '',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    );
  });
});

describe('risks filesystem service', () => {
  let tmpDir: string;
  const projectRef = {
    programId: 'HOME',
    axisId: 'REFO',
    folderName: '000001 Reforma cocina',
  };

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'antea-risks-'));
    const projectDir = path.join(tmpDir, projectRef.programId, projectRef.axisId, projectRef.folderName);
    await fs.mkdir(projectDir, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('returns an empty list when risks.yaml does not exist yet', async () => {
    const file = await listProjectRisks(tmpDir, projectRef);
    assert.deepEqual(file, { version: 1, risks: [] });
  });

  it('creates, updates, edits mitigation plan, and deletes risks without persisting level', async () => {
    const created = await createProjectRisk(tmpDir, {
      ...projectRef,
      title: '  Sobrecoste en materiales  ',
      category: 'Económico',
      probability: 4,
      severity: 4,
      mitigation: 4,
      mitigationPlan: 'Solicitar tres presupuestos cerrados antes de adjudicar.',
    });

    assert.equal(created.risk.title, 'Sobrecoste en materiales');
    assert.equal(created.risk.category, 'Económico');
    assert.equal(calculateRiskLevel(created.risk), 64);
    assert.equal(created.file.risks.length, 1);

    const risksPath = path.join(
      tmpDir,
      projectRef.programId,
      projectRef.axisId,
      projectRef.folderName,
      RISKS_FILE_NAME,
    );
    const rawYaml = await fs.readFile(risksPath, 'utf8');
    assert.equal(rawYaml.includes('level:'), false);
    assert.equal(rawYaml.includes('Económico'), true);

    const updated = await updateProjectRisk(tmpDir, {
      ...projectRef,
      id: created.risk.id,
      title: 'Retraso en entrega de mobiliario',
      category: 'Temporal',
      probability: 3,
      severity: 3,
      mitigation: 3,
    });

    assert.equal(updated.risk.title, 'Retraso en entrega de mobiliario');
    assert.equal(updated.risk.category, 'Temporal');
    assert.equal(
      updated.risk.mitigationPlan,
      'Solicitar tres presupuestos cerrados antes de adjudicar.',
    );

    const updatedPlan = await updateProjectRiskMitigationPlan(tmpDir, {
      ...projectRef,
      id: created.risk.id,
      mitigationPlan: 'Pedir el mobiliario 6 semanas antes e incluir penalización por retraso.',
    });
    assert.equal(
      updatedPlan.risk.mitigationPlan,
      'Pedir el mobiliario 6 semanas antes e incluir penalización por retraso.',
    );

    const deleted = await deleteProjectRisk(tmpDir, {
      ...projectRef,
      id: created.risk.id,
    });
    assert.equal(deleted.deletedId, created.risk.id);
    assert.equal(deleted.file.risks.length, 0);
  });

  it('throws when the target project folder does not exist', async () => {
    await assert.rejects(
      () =>
        listProjectRisks(tmpDir, {
          programId: 'HOME',
          axisId: 'REFO',
          folderName: '999999 No existe',
        }),
      /No se encontró la carpeta del proyecto/,
    );
  });
});
