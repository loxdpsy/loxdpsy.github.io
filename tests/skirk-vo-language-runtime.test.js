const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'skirk-rift.js'), 'utf8');
const setterMatches = Array.from(source.matchAll(/window\.__giSetSkirkVoLang = \(lang\) => \{([\s\S]*?)\n    \};/g));
assert.equal(setterMatches.length, 1, 'the language setter has one authoritative definition');
const setter = `window.__giSetSkirkVoLang = (lang) => {${setterMatches[0][1]}\n};`;
const voiceLineMatches = Array.from(source.matchAll(/window\.__giPlaySkirkVoiceLine = \(idx, withFullRift\) => \{([\s\S]*?)\n    \};/g));
assert.equal(voiceLineMatches.length, 1, 'voice-line replay has one implementation');
const playVoiceLine = `window.__giPlaySkirkVoiceLine = (idx, withFullRift) => {${voiceLineMatches[0][1]}\n};`;

function makeClassList() {
  const values = new Set();
  return {
    toggle(name, force) {
      const enabled = force === undefined ? !values.has(name) : Boolean(force);
      if (enabled) values.add(name); else values.delete(name);
      return enabled;
    },
    contains(name) { return values.has(name); }
  };
}

function makeControl(language) {
  return {
    getAttribute(name) { return name === 'data-skirk-vo-lang' ? language : null; },
    classList: makeClassList()
  };
}

test('the Skirk VO toggle persists the choice and keeps the hero label and language controls in sync', () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename: 'js/skirk-rift.js' }), 'the voice module must parse so its toggle can initialize');
  const heroButton = { textContent: 'VO: EN' };
  const controls = [makeControl('en'), makeControl('jp')];
  const saved = new Map();
  const window = {};
  const document = {
    getElementById(id) {
      assert.equal(id, 'skirk-vo-lang-btn');
      return heroButton;
    },
    querySelectorAll(selector) {
      assert.equal(selector, '[data-skirk-vo-lang]');
      return controls;
    }
  };
  const context = {
    window,
    document,
    localStorage: { setItem(key, value) { saved.set(key, value); } }
  };

  vm.runInNewContext(`let skirkVoLang = 'en'; const SKIRK_VO_LANG_KEY = 'test-skirk-vo-lang'; ${setter}`, context);

  assert.equal(window.__giSetSkirkVoLang('jp'), 'jp');
  assert.equal(heroButton.textContent, 'VO: JP');
  assert.equal(controls[0].classList.contains('is-active'), false);
  assert.equal(controls[1].classList.contains('is-active'), true);
  assert.equal(saved.get('test-skirk-vo-lang'), 'jp');

  assert.equal(window.__giSetSkirkVoLang('en'), 'en');
  assert.equal(heroButton.textContent, 'VO: EN');
  assert.equal(controls[0].classList.contains('is-active'), true);
  assert.equal(controls[1].classList.contains('is-active'), false);
  assert.equal(saved.get('test-skirk-vo-lang'), 'en');

  assert.match(source, /voLangBtn\.addEventListener\('click', \(\) => \{\s*window\.__giSetSkirkVoLang\(skirkVoLang === 'en' \? 'jp' : 'en'\);/);
});

test('replaying a Skirk voice line follows the selected EN or JP language', () => {
  const playbackCalls = [];
  const heroButton = { textContent: 'VO: EN' };
  const window = {
    __giSkirkVoiceImpact(index) { this.lastImpact = index; }
  };
  const document = {
    getElementById() { return heroButton; },
    querySelectorAll() { return []; }
  };
  const context = {
    window,
    document,
    localStorage: { setItem() {} },
    SKIRK_VOICELINES: [{ enUrls: ['voice-en.ogg'], jpUrls: ['voice-jp.ogg'] }],
    warmSkirkSfx() {},
    stopAllSkirkAudio() {},
    playSkirkVoiceChain(urls, index, onAudioStart) {
      playbackCalls.push({ urls, index });
      onAudioStart({ duration: 1.25 }, index, urls.length);
    },
    clearTimeout() {},
    setTimeout() { return 1; }
  };

  vm.runInNewContext(`let skirkVoLang = 'en'; let lastVoiceIdx = -1; const SKIRK_VO_LANG_KEY = 'test'; ${setter} ${playVoiceLine}`, context);
  window.__giSetSkirkVoLang('jp');
  window.__giPlaySkirkVoiceLine(0, false);
  assert.deepEqual(Array.from(playbackCalls[0].urls), ['voice-jp.ogg']);
  assert.equal(playbackCalls[0].index, 0);

  window.__giSetSkirkVoLang('en');
  window.__giPlaySkirkVoiceLine(0, false);
  assert.deepEqual(Array.from(playbackCalls[1].urls), ['voice-en.ogg']);
});
