import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import xpath from 'xpath';
import { applyXmlDiff, isXmlDiffDocument, parseXml } from './xml-diff.js';

describe('x4 RFC 5261 XML diff patcher', () => {
  it('applies <add> (append, prepend, before, after, @attr), <replace>, and <remove>', () => {
    const base = parseXml(`<?xml version="1.0" encoding="utf-8"?>
      <factions>
        <faction id="argon" name="Argon Federation" legacy="1">
          <color r="0" g="120" b="255"/>
        </faction>
        <faction id="paranid" name="Godrealm">
          <color r="180" g="0" b="220"/>
        </faction>
      </factions>
    `).document;

    const patch = parseXml(`<?xml version="1.0" encoding="utf-8"?>
      <diff>
        <add sel="/factions">
          <faction id="terran" name="Terran Protectorate"/>
        </add>
        <add sel="/factions" pos="prepend">
          <faction id="player" name="Player"/>
        </add>
        <add sel="//faction[@id='paranid']" pos="before">
          <faction id="teladi" name="Teladi Company"/>
        </add>
        <add sel="//faction[@id='paranid']" pos="after">
          <faction id="split" name="Zyarth Patriarchy"/>
        </add>
        <add sel="//faction[@id='terran']" type="@shortname">TER</add>
        <replace sel="//faction[@id='argon']/@name">Argon Prime Federation</replace>
        <replace sel="//faction[@id='paranid']/color">
          <color r="200" g="20" b="240"/>
        </replace>
        <remove sel="//faction[@id='argon']/@legacy"/>
        <remove sel="//faction[@id='split']"/>
      </diff>
    `).document;

    assert.equal(isXmlDiffDocument(base), false);
    assert.equal(isXmlDiffDocument(patch), true);

    const res = applyXmlDiff(base, patch, { source: 'test-mod', targetPath: 'libraries/factions.xml' });
    assert.equal(res.warnings.length, 0);
    assert.equal(res.appliedCount, 9);

    const factionIds = (
      xpath.select('/factions/faction/@id', base as unknown as globalThis.Node) as unknown as Array<{ value: string }>
    ).map((a) => a.value);

    assert.deepEqual(factionIds, ['player', 'argon', 'teladi', 'paranid', 'terran']);

    const terranShort = xpath.select1(
      'string(//faction[@id="terran"]/@shortname)',
      base as unknown as globalThis.Node,
    );
    assert.equal(terranShort, 'TER');

    const argonName = xpath.select1(
      'string(//faction[@id="argon"]/@name)',
      base as unknown as globalThis.Node,
    );
    assert.equal(argonName, 'Argon Prime Federation');

    const argonLegacy = xpath.select(
      '//faction[@id="argon"]/@legacy',
      base as unknown as globalThis.Node,
    ) as unknown[];
    assert.equal(argonLegacy.length, 0);

    const paranidRed = xpath.select1(
      'string(//faction[@id="paranid"]/color/@r)',
      base as unknown as globalThis.Node,
    );
    assert.equal(paranidRed, '200');
  });

  it('collects non-fatal warnings for unmatched or invalid selectors without aborting', () => {
    const base = parseXml(`<universe><sector id="sec_1" owner="argon"/></universe>`).document;
    const patch = parseXml(`
      <diff>
        <replace sel="//sector[@id='does_not_exist']/@owner">xenon</replace>
        <add sel="///[invalid-xpath">
          <sector id="bad"/>
        </add>
        <replace sel="//sector[@id='sec_1']/@owner">terran</replace>
      </diff>
    `).document;

    const res = applyXmlDiff(base, patch, { source: 'broken-mod', targetPath: 'universe.xml' });
    assert.equal(res.appliedCount, 1);
    assert.equal(res.warnings.length, 2);
    assert.equal(res.warnings[0]!.code, 'DIFF_SEL_NOT_FOUND');
    assert.equal(res.warnings[1]!.code, 'DIFF_INVALID_XPATH');

    const owner = xpath.select1(
      'string(//sector[@id="sec_1"]/@owner)',
      base as unknown as globalThis.Node,
    );
    assert.equal(owner, 'terran');
  });
});
