import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyDiplomaticStanding,
  formatDiplomacyValue,
  formatPlayTime,
  rawRelationToUiScale,
  resolveFactionRelation,
} from './diplomacy.js';
import type { SaveSummary } from './saves.js';
import type { FactionDefinition } from './universe.js';

function makeFaction(
  id: string,
  relations: Record<string, number> = {},
  defaultRelation = 0,
): FactionDefinition {
  return {
    id,
    name: id.toUpperCase(),
    shortName: id.slice(0, 3).toUpperCase(),
    color: { r: 100, g: 150, b: 200, a: 255, hex: '#6496C8' },
    defaultRelation,
    relations,
  };
}

function makeSave(relations: Record<string, Record<string, number>>): SaveSummary {
  return {
    schemaVersion: 1,
    saveKey: 'save_001',
    analyzedAt: '2027-01-01T12:00:00.000Z',
    source: {
      sourceFileName: 'save_001.xml.gz',
      sourceSize: 1024,
      sourceMtimeMs: 1700000000000,
    },
    metadata: {
      saveName: '#001',
      saveDate: 1798821327,
      gameVersion: '900',
      gameBuild: '611726',
      modified: false,
      timePlayedSeconds: 3600,
      gameStart: 'x4ep1_gamestart_terran1',
      guid: 'TEST-GUID',
      playerName: 'Pilot',
      playerMoney: 15000,
      patches: [],
    },
    sectors: {},
    relations,
  };
}

describe('diplomacy helpers', () => {
  it('converts X4 raw float relations [-1..+1] to logarithmic [-30..+30] scale', () => {
    assert.equal(rawRelationToUiScale(0), 0);
    assert.equal(rawRelationToUiScale(0.0005), 0);
    assert.equal(rawRelationToUiScale(-0.0005), 0);
    assert.equal(rawRelationToUiScale(0.0032), 5);
    assert.equal(rawRelationToUiScale(0.01), 10);
    assert.equal(rawRelationToUiScale(0.032), 15);
    assert.equal(rawRelationToUiScale(0.1), 20);
    assert.equal(rawRelationToUiScale(0.32), 25);
    assert.equal(rawRelationToUiScale(1), 30);
    assert.equal(rawRelationToUiScale(-0.01), -10);
    assert.equal(rawRelationToUiScale(-0.032), -15);
    assert.equal(rawRelationToUiScale(-0.1), -20);
    assert.equal(rawRelationToUiScale(-0.32), -25);
    assert.equal(rawRelationToUiScale(-1), -30);
  });

  it('resolves relations prioritizing save (direct & symmetric) then static fallback', () => {
    const factions = new Map<string, FactionDefinition>([
      ['argon', makeFaction('argon', { terran: -0.01, boron: 0.1 })],
      ['terran', makeFaction('terran', { xenon: -1 })],
      ['boron', makeFaction('boron', {})],
      ['xenon', makeFaction('xenon', {}, -1)],
    ]);

    const save = makeSave({
      player: { argon: 0.1, terran: 0.0032 },
      argon: { xenon: -1 },
    });

    // Self
    assert.deepEqual(resolveFactionRelation('player', 'player', save, factions), {
      raw: 1,
      uiValue: 30,
      source: 'self',
    });

    // Direct from save
    assert.deepEqual(resolveFactionRelation('player', 'argon', save, factions), {
      raw: 0.1,
      uiValue: 20,
      source: 'save',
    });

    // Symmetric from save
    assert.deepEqual(resolveFactionRelation('terran', 'player', save, factions), {
      raw: 0.0032,
      uiValue: 5,
      source: 'save',
    });

    // Static fallback when absent in save
    assert.deepEqual(resolveFactionRelation('argon', 'boron', save, factions), {
      raw: 0.1,
      uiValue: 20,
      source: 'static',
    });

    // Default 0 when absent everywhere
    assert.deepEqual(resolveFactionRelation('player', 'boron', save, factions), {
      raw: 0,
      uiValue: 0,
      source: 'default',
    });
  });

  it('classifies diplomatic standing tiers accurately', () => {
    const factions = new Map<string, FactionDefinition>();
    const save = makeSave({
      player: {
        ally_f: 0.1, // +20
        friendly_f: 0.01, // +10
        neutral_f: 0.0032, // +5
        hostile_f: -0.032, // -15
        enemy_f: -0.32, // -25
      },
    });

    assert.equal(classifyDiplomaticStanding('player', null, save, factions).tier.id, 'unowned');
    assert.equal(classifyDiplomaticStanding('player', 'player', save, factions).tier.id, 'self');
    assert.equal(classifyDiplomaticStanding('player', 'ally_f', save, factions).tier.id, 'ally');
    assert.equal(
      classifyDiplomaticStanding('player', 'friendly_f', save, factions).tier.id,
      'friendly',
    );
    assert.equal(
      classifyDiplomaticStanding('player', 'neutral_f', save, factions).tier.id,
      'neutral',
    );
    assert.equal(
      classifyDiplomaticStanding('player', 'hostile_f', save, factions).tier.id,
      'hostile',
    );
    assert.equal(classifyDiplomaticStanding('player', 'enemy_f', save, factions).tier.id, 'enemy');
  });

  it('formats diplomacy values and play time cleanly', () => {
    assert.equal(formatDiplomacyValue(20), '+20');
    assert.equal(formatDiplomacyValue(0), '0');
    assert.equal(formatDiplomacyValue(-15), '-15');

    assert.equal(formatPlayTime(23.6), '24s');
    assert.equal(formatPlayTime(750), '12m');
    assert.equal(formatPlayTime(7320), '2h 2m');
    assert.equal(formatPlayTime(90060), '1d 1h 1m');
  });
});
