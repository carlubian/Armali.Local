import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEmptySectorResources, type SectorDefinition } from '../../shared/universe.js';
import {
  computeSectorHighlights,
  formatCompactAmount,
  formatSunlightPercent,
  hexToRgba,
} from './highlights.js';

function makeSector(
  id: string,
  sunlight: number,
  ore: number,
  silicon = 0,
): SectorDefinition {
  const resources = createEmptySectorResources();
  resources.ore = ore;
  resources.silicon = silicon;
  return {
    id,
    clusterId: 'c1',
    name: id,
    offsetX: 0,
    offsetY: 0,
    ownerFactionId: null,
    ownerSource: 'none',
    sunlight,
    resources,
  };
}

describe('map/highlights', () => {
  it('computes normalized sunlight and logarithmic resource intensities', () => {
    const sectors = [
      makeSector('empty', 0, 0),
      makeSector('moderate', 100, 10_000),
      makeSector('rich', 200, 1_000_000),
    ];

    const none = computeSectorHighlights(sectors, 'none');
    assert.equal(none.maxValue, 0);
    assert.equal(none.intensities.size, 0);

    const sun = computeSectorHighlights(sectors, 'sunlight');
    assert.equal(sun.maxValue, 200);
    assert.equal(sun.intensities.get('empty'), 0);
    assert.equal(sun.intensities.get('moderate'), 0.5);
    assert.equal(sun.intensities.get('rich'), 1);

    const ore = computeSectorHighlights(sectors, 'ore');
    assert.equal(ore.maxValue, 1_000_000);
    assert.equal(ore.intensities.get('empty'), 0);
    const modIntensity = ore.intensities.get('moderate')!;
    const richIntensity = ore.intensities.get('rich')!;
    assert.ok(modIntensity > 0.4 && modIntensity < 0.9, 'Log scale keeps moderate sectors visible');
    assert.equal(richIntensity, 1);
  });

  it('formats compact amounts, sunlight percentages, and rgba colors', () => {
    assert.equal(formatCompactAmount(0), '0');
    assert.equal(formatCompactAmount(850), '850');
    assert.equal(formatCompactAmount(12_500), '12.5K');
    assert.equal(formatCompactAmount(2_000_000), '2M');
    assert.equal(formatCompactAmount(1_500_000_000), '1.5B');

    assert.equal(formatSunlightPercent(150), '150%');
    assert.equal(formatSunlightPercent(125.44), '125.4%');

    assert.equal(hexToRgba('#38bdf8', 0.5), 'rgba(56, 189, 248, 0.5)');
  });
});
