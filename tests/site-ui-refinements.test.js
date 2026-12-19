const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const refinements = fs.readFileSync(path.join(root, 'css', 'ui-refinements.css'), 'utf8');
const baseCss = fs.readFileSync(path.join(root, 'css', 'base.css'), 'utf8');
const heroDashboardCss = fs.readFileSync(path.join(root, 'css', 'hero-dashboard.css'), 'utf8');
const genshinCss = fs.readFileSync(path.join(root, 'css', 'genshin.css'), 'utf8');
const pagesCss = fs.readFileSync(path.join(root, 'css', 'pages.css'), 'utf8');
const atlasCss = fs.readFileSync(path.join(root, 'css', 'atlas-bento.css'), 'utf8');
const fxCss = fs.readFileSync(path.join(root, 'css', 'fx.css'), 'utf8');
const popover = fs.readFileSync(path.join(root, 'js', 'discord-activity-popover.js'), 'utf8');
const paimonLoader = fs.readFileSync(path.join(root, 'js', 'paimon-loader.js'), 'utf8');
const core = fs.readFileSync(path.join(root, 'js', 'core.js'), 'utf8');
const cursorJs = fs.readFileSync(path.join(root, 'js', 'cursor.js'), 'utf8');
const chromeJs = fs.readFileSync(path.join(root, 'js', 'chrome.js'), 'utf8');

function cssBlock(selector) {
  const start = refinements.indexOf(selector + ' {');
  assert.notEqual(start, -1, `Missing CSS theme rule: ${selector}`);
  const open = refinements.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < refinements.length; i += 1) {
    if (refinements[i] === '{') depth += 1;
    if (refinements[i] === '}' && --depth === 0) return refinements.slice(open + 1, i);
  }
  assert.fail(`Unclosed CSS theme rule: ${selector}`);
}

function cssLastBlock(selector) {
  const start = refinements.lastIndexOf(selector + ' {');
  assert.notEqual(start, -1, `Missing final CSS rule: ${selector}`);
  const open = refinements.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < refinements.length; i += 1) {
    if (refinements[i] === '{') depth += 1;
    if (refinements[i] === '}' && --depth === 0) return refinements.slice(open + 1, i);
  }
  assert.fail(`Unclosed final CSS rule: ${selector}`);
}

function cssToken(block, name) {
  const match = block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\s*;`, 'i'));
  assert.ok(match, `Expected hex theme token --${name}`);
  return match[1];
}

function readShowcaseRecords() {
  const startMarker = '/* SHOWCASE:START */';
  const endMarker = '/* SHOWCASE:END */';
  const sectionStart = html.indexOf(startMarker);
  const sectionEnd = html.indexOf(endMarker, sectionStart + startMarker.length);
  assert.ok(sectionStart >= 0 && sectionEnd > sectionStart, 'Expected ordered showcase markers');
  const section = html.slice(sectionStart, sectionEnd);
  const property = section.indexOf('enkaShowcase:');
  const arrayStart = section.indexOf('[', property);
  assert.ok(property >= 0 && arrayStart > property, 'Expected Enka showcase array');
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = arrayStart; index < section.length; index += 1) {
    const char = section[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '[') depth += 1;
    else if (char === ']' && --depth === 0) return JSON.parse(section.slice(arrayStart, index + 1));
  }
  assert.fail('Unterminated Enka showcase array');
}

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
    const [r, g, b] = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('Genshin hero copy stays local while all shared page tabs remain intact', () => {
  const heroStart = html.indexOf('<section class="hero" id="top"');
  const heroEnd = html.indexOf('<!-- Primary Organization: Etherealmber -->', heroStart);
  const hero = html.slice(heroStart, heroEnd);
  const tabsStart = html.indexOf('<nav class="nav__page-tabs" id="site-page-tabs"');
  const tabsEnd = html.indexOf('</nav>', tabsStart);
  const tabs = html.slice(tabsStart, tabsEnd);

  assert.match(hero, /Genshin Impact <span class="hero__title-accent">Live Station<\/span>/);
  assert.match(hero, /Current Patch &amp; Nations/);
  assert.doesNotMatch(hero, /Archive of Etherealmber|worlds beyond|founder of <strong>Etherealmber|Explore Etherealmber|Don Toliver|Black Clover/);
  for (const page of ['GENSHIN', 'SKIRK', 'ASTA', 'DON TOLIVER', 'ETHEREALMBER']) assert.match(tabs, new RegExp(page));
});

test('Genshin hero metadata is a responsive, accessible status dashboard', () => {
  const heroStart = html.indexOf('<section class="hero" id="top"');
  const heroEnd = html.indexOf('<!-- Primary Organization: Etherealmber -->', heroStart);
  const hero = html.slice(heroStart, heroEnd);

  assert.match(html, /<link rel="stylesheet" href="css\/hero-dashboard\.css\?v=1">/);
  assert.match(hero, /<dt>[^<]*<span class="dot"[^>]*><\/span> Current Patch<\/dt>\s*<dd id="meta-patch">/);
  assert.match(hero, /<dd id="meta-stream" class="hfact__countdowns" role="list" aria-label="Next countdowns">/);
  assert.match(hero, /<dt>[^<]*<span class="dot dot--teal"[^>]*><\/span> Region<\/dt>\s*<dd id="meta-region">/);
  assert.match(heroDashboardCss, /grid-template-columns:\s*minmax\(0, \.88fr\) minmax\(0, \.88fr\) minmax\(0, 1\.72fr\) minmax\(0, \.88fr\)/);
  assert.match(heroDashboardCss, /\.hero__meta \.hfact\s*\{[\s\S]*?min-height:\s*118px/);
  assert.match(heroDashboardCss, /\.hfact__countdown-row\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\) auto/);
  assert.match(heroDashboardCss, /\.hfact__countdown-tag--pending/);
  assert.match(heroDashboardCss, /@media \(max-width: 860px\)[\s\S]*?\.hero__meta \.hfact:nth-child\(3\)/);
});

test('the document title tracks the configured Genshin version across page chrome updates', () => {
  const start = chromeJs.indexOf('function getGenshinPageTitle(');
  const end = chromeJs.indexOf('function getPageTitle(', start);
  assert.ok(start >= 0 && end > start, 'Genshin page-title formatter exists');
  const formatter = chromeJs.slice(start, end);
  const title = vm.runInNewContext(`${formatter}\ngetGenshinPageTitle({ currentVersion: '7.4' });`);

  assert.equal(title, 'Хайтэм? · Genshin Impact Live Station (v7.4)');
  assert.match(html, /<title>Хайтэм\? · Genshin Impact Live Station \(v7\.3\)<\/title>/);
  assert.match(chromeJs, /document\.title = getPageTitle\(key, meta\)/);
  assert.match(chromeJs, /document\.title = getPageTitle\(k, meta\)/);
  assert.match(chromeJs, /window\.__syncGenshinTitle = function syncGenshinTitle\(\)/);
  assert.match(core, /window\.__syncGenshinTitle\(\)/);
});

test('the shared Cyrillic header wordmark stays constant while its active page label changes', () => {
  const pageChrome = chromeJs.slice(chromeJs.indexOf('const PAGE_CHROME'), chromeJs.indexOf('window.__syncThemeLabels'));
  for (const page of ['skirk', 'asta', 'dontoliver', 'etherealmber']) {
    const start = pageChrome.indexOf(`${page}: {`);
    const end = pageChrome.indexOf('\n      }', start);
    const entry = pageChrome.slice(start, end);
    assert.match(entry, /brandWord: 'Хайтэм'/, `${page} uses the shared Cyrillic wordmark`);
    assert.match(entry, /brandSuffix: '\?'/, `${page} keeps the question-mark styling`);
    assert.match(entry, /brandSub: 'Хайтэм\?'/, `${page} keeps the matching reflection`);
  }
  assert.match(chromeJs, /const activeBrandLabel = shortNames\[key\] \|\| key\.toUpperCase\(\)/);
  assert.match(chromeJs, /aria-label', meta\.brandWord \+ meta\.brandSuffix \+ ' · ' \+ activeBrandLabel \+ ' Top'/);
});

test('the Skirk choice section is removed without changing unrelated Asta or team copy', () => {
  assert.doesNotMatch(html, /Why I Chose Skirk|skirk-why-title|skirk-personal-copy|class="skirk-essay"|class="skirk-pillars"/);
  assert.match(html, /When I build my own projects from scratch \(<em>Etherealmber<\/em>\)/);
  assert.match(core, /thanks to Fischl/);
});

test('the Genshin intro hides the persistent bottom controls until the loader exits', () => {
  const introIsolation = genshinCss.slice(genshinCss.indexOf('/* Shared intro overlays isolate the page beneath them while they are active. */'));
  assert.match(introIsolation, /html\.js\.is-loading #site-quick-tools,[\s\S]*?html\.js\.is-loading \.btt-fab\s*\{[\s\S]*?visibility:hidden !important;[\s\S]*?pointer-events:none !important;/);
});

test('global Discord dialog restores the former profile details beside the live activity and keeps history collapsed', () => {
  const dialogStart = html.indexOf('<dialog class="discord-activity-dialog" id="discord-activity-dialog"');
  const dialogEnd = html.indexOf('</dialog>', dialogStart);
  const dialog = html.slice(dialogStart, dialogEnd);

  assert.doesNotMatch(html, /id="gi-rpc-card"/);
  assert.match(html, /id="discord-activity-trigger"[^>]*aria-haspopup="dialog"/);
  assert.match(html, /id="discord-activity-trigger"[^>]*aria-controls="discord-activity-dialog"/);
  assert.match(dialog, /class="discord-dialog__panel gi-rpc"/);
  for (const id of [
    'discord-dialog-profile-card', 'discord-dialog-title', 'gi-rpc-main-avatar', 'gi-rpc-bio', 'gi-rpc-local-time',
    'gi-rpc-views-count', 'gi-rpc-socials', 'gi-rpc-ws-pill', 'gi-rpc-status-dot',
    'discord-dialog-avatar', 'discord-dialog-devices', 'discord-dialog-custom-status',
    'discord-dialog-activities', 'discord-dialog-primary-progress'
  ]) assert.match(dialog, new RegExp(`id="${id}"`), `${id} stays in the shared dialog`);
  assert.match(dialog, /aria-label="Discord profile"/);
  assert.match(dialog, /aria-label="Live Discord activity"/);
  assert.match(dialog, /<details class="discord-dialog__history gi-rpc__history" id="gi-rpc-history">\s*<summary>/);
  assert.doesNotMatch(dialog.match(/<details class="discord-dialog__history[\s\S]*?<\/details>/)[0], /\sopen(?:\s|>)/);
  assert.doesNotMatch(html, /discord-dialog-history-toggle|discord-dialog-full-card/);

  assert.match(core, /const card = \$\('gi-rpc-card'\) \|\| \$\('discord-dialog-profile-card'\)/);
  assert.match(core, /const dcAva = \$\('gi-rpc-dc-avatar'\) \|\| \$\('discord-dialog-avatar'\)/);
  assert.match(core, /const devEl = \$\('gi-rpc-devices'\) \|\| \$\('discord-dialog-devices'\)/);
  assert.match(core, /const actTitleEl = \$\('gi-rpc-act-title'\) \|\| \$\('discord-dialog-activity-title'\)/);
  assert.match(core, /const displayEl = \$\('gi-rpc-display'\) \|\| \$\('discord-dialog-title'\)/);
  assert.match(popover, /window\.addEventListener\('loxdpsy:discord-presence', acceptPresence\)/);
  const dialogStyles = refinements.slice(refinements.indexOf('/* Restored RPC profile, paired'));
  assert.match(dialogStyles, /\.discord-dialog__layout\s*\{[\s\S]*?grid-template-columns: minmax\(0, \.88fr\) 14px minmax\(0, 1\.12fr\)/);
  assert.match(dialogStyles, /@media \(max-width: 820px\)[\s\S]*?\.discord-dialog__layout\s*\{[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__p-top\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__dc-info\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%/);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__dc-user\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__topbar \.discord-dialog__eyebrow\s*\{[^}]*overflow-wrap:\s*anywhere/);
});

test('Discord profile restores its horizontal layout while only the avatar decoration is aligned', () => {
  assert.doesNotMatch(refinements, /Center the live Discord avatar, identity, and activity as one vertical presence block/);
  assert.doesNotMatch(refinements, /Keep the profile identity stacked and centered on the narrowest screens/);
  assert.match(genshinCss, /\.gi-rpc__p-top\s*\{[^}]*display:flex;[^}]*align-items:center;[^}]*gap:12px/);
  assert.match(genshinCss, /\.gi-rpc__dc-ava\s*\{[^}]*flex:0 0 48px;[^}]*width:48px;[^}]*height:48px/);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__p-top\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.doesNotMatch(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__p-top\s*\{[^}]*flex-direction:\s*column/);
  assert.doesNotMatch(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__dc-row\s*\{[^}]*display:\s*grid/);
  assert.match(refinements, /Align only Discord's avatar decoration to the avatar frame at each breakpoint[\s\S]*?\.gi-rpc__dc-ava \.gi-rpc__dc-deco\s*\{[^}]*top:\s*-10\.4% !important;[^}]*left:\s*-10\.4% !important;[^}]*width:\s*120\.8% !important;[^}]*height:\s*120\.8% !important;[^}]*max-width:\s*none !important;[^}]*max-height:\s*none !important;[^}]*object-fit:\s*contain !important/);
  assert.match(html, /ui-refinements\.css\?v=132["']/);
});

test('Genshin countdowns honor an early server reopening and identify the active banners', () => {
  assert.match(core, /function getBannerTargetMs\(/);
  assert.match(core, /function hasActiveWishBanner\(/);
  assert.match(core, /early\\s\+server\\s\+reopening/i);
  assert.match(core, /const bannerLive = targetEnded && !scheduleUnconfirmed && hasActiveWishBanner\(nowMs\)/);
  assert.ok(core.includes("active.push(makeItem(`${bannerLabel}`, 'Live now', { state: 'live' }))"));
  assert.match(html, /id="banner-live-banner"[^>]*role="status"/);
  assert.match(html, /maintenanceEndISO:\s*""/);
  assert.match(html, /maintenanceNote:\s*"[^"]*end time is unpublished; no duration is assumed/i);
});

test('countdown metadata advances to v7.3 → v7.4 and labels unverified dates as estimates', () => {
  assert.match(html, /currentVersion:\s*'7\.3'/);
  assert.match(html, /currentVersionDate:\s*'2026-12-16'/);
  assert.match(html, /nextVersion:\s*'7\.4'/);
  assert.match(html, /nextVersionDate:\s*'2027-01-27'/);
  assert.match(html, /nextVersionDateStatus:\s*'expected'/);
  assert.match(html, /Community estimates for Phase II start times: Jan 5 at 6 PM in Asia, Jan 6 at 1 AM in Europe, and Jan 6 at 7 AM in America/);
  assert.match(html, /bannerReleaseNote:\s*"Community estimate from Gengamer; Phase II regional start times are not officially confirmed/);
  assert.match(html, /livestreamNote:\s*"Estimated community listing; awaiting official HoYoverse announcement/);
  assert.ok(core.includes("dateStatus === 'expected' ? 'Expected'"));
  assert.ok(core.includes("scheduleUnconfirmed ? 'Expected Banner' : 'Upcoming Banner'"));
  assert.doesNotMatch(core, /current v7\.2 Phase II/);
  assert.ok(core.includes('v${lsVersion} Special Program'));
  assert.ok(core.includes('v${maintenanceVersion} Maintenance'));
  assert.match(core, /End time not confirmed/);
});

test('v7.2 banner and Chronicled Wish copy follows its date window while v7.3 Phase II stays expected', () => {
  assert.ok(html.includes('id="v72-tab-label"'));
  assert.ok(html.includes('id="v72-phase-status">v7.2 Phase II</span>'));
  assert.ok(html.includes('id="v72-zibai-status">RERUN</span>'));
  assert.ok(html.includes('id="v72-linnea-status">RERUN</span>'));
  assert.ok(html.includes('id="chron-wish-status"'));
  assert.match(core, /const v72Active = v72NowMs >= v72StartMs && v72NowMs < v72EndMs/);
  assert.ok(core.includes("v72Active ? 'Live · v7.2 P2'"));
  assert.ok(core.includes("v72Active ? 'LIVE · RERUN'"));
  assert.ok(core.includes("v72Active ? 'Running alongside:'"));
  assert.ok(core.includes("v72Active ? 'Closes Dec 15, 2026'"));
  assert.match(html, /Expected &middot; Jan 5 &ndash; Jan 26, 2027/);
  assert.doesNotMatch(html, /Maintenance \(5h\)|ENDED &middot; RERUN|LIVE NOW &middot; Nov 24|ARCHIVED &middot; Nov 24/);
  assert.ok(core.includes('Expected Phase II: Nicole and Varka'));
});

test('the Genshin-only navigation rail is removed while shared page tabs remain', () => {
  assert.doesNotMatch(html, /gi-subnav|subnav-hover-zone/);
  assert.doesNotMatch(core, /gi-subnav|subnav-hover-zone|setupMobileSubnavDrawer|setupSidebarScrollSpy/);
  assert.doesNotMatch(baseCss, /gi-subnav|subnav-hover-zone/);
  assert.doesNotMatch(genshinCss, /gi-subnav|subnav-hover-zone/);
  assert.match(html, /<nav class="nav__page-tabs" id="site-page-tabs"[\s\S]*?GENSHIN[\s\S]*?SKIRK[\s\S]*?ASTA[\s\S]*?DON TOLIVER[\s\S]*?ETHEREALMBER[\s\S]*?<\/nav>/);
  assert.match(html, /id="mobile-menu"[\s\S]*?Profile Card &amp; Stats[\s\S]*?Enka Live Party/);
  assert.match(core, /e\.target\.closest\('\.hero__cta a\[href\^="#"\], #mobile-menu a\[href\^="#"\]'\)/);
});

test('shared utilities stay in the lower-left corner across pages and only dock with the NITROUS menu', () => {
  const chrome = fs.readFileSync(path.join(root, 'js', 'chrome.js'), 'utf8');
  const nitrous = fs.readFileSync(path.join(root, 'js', 'nitrous.js'), 'utf8');

  assert.match(html, /id="site-quick-tools"[\s\S]*?id="theme-toggle-btn"[\s\S]*?id="sfx-toggle-btn"[\s\S]*?id="replay-loader-btn"/);
  assert.doesNotMatch(chrome, /gi-subnav|subnav-hover-zone|genshinDock/);
  assert.match(chrome, /if \(page === 'dontoliver' && dtDock\)/);
  assert.match(chrome, /dtDock\.appendChild\(quickTools\)/);
  assert.match(chrome, /document\.body\.insertBefore\(quickTools, dialog \|\| null\)/);
  assert.match(refinements, /\.site-quick-tools:not\(\.site-quick-tools--docked\)\s*\{[\s\S]*?left: max\(12px, env\(safe-area-inset-left, 0px\)\) !important/);
  assert.doesNotMatch(refinements, /gi-subnav-dockbar|gi-subnav__dockmenu/);
  assert.match(refinements, /html\[data-page="dontoliver"\] #dt-dock > #site-quick-tools/);
  assert.match(nitrous, /dockMenu\.setAttribute\('aria-label', next \? 'Close NITROUS quick menu'/);
  assert.match(nitrous, /document\.addEventListener\('pointerdown',[\s\S]*?closeDockMenu\(\)/);
});

test('Back to Top is shared, functional, and placed in the lower-right corner on every page', () => {
  const chrome = fs.readFileSync(path.join(root, 'js', 'chrome.js'), 'utf8');
  const buttonCount = (html.match(/id="back-to-top-fab"/g) || []).length;
  assert.equal(buttonCount, 1);
  assert.match(html, /id="back-to-top-progress"/);
  assert.match(chrome, /function initBackToTopControl\(\)/);
  assert.match(chrome, /window\.addEventListener\('scroll', update, \{ passive: true \}\)/);
  assert.match(chrome, /window\.scrollTo\(\{ top: 0, behavior: reduceMotion \? 'auto' : 'smooth' \}\)/);
  assert.match(chrome, /button\.tabIndex = visible \? 0 : -1/);
  assert.match(refinements, /html\[data-page\] \.btt-fab\s*\{[\s\S]*?left: auto !important;[\s\S]*?right: max\(12px, env\(safe-area-inset-right, 0px\)\) !important;[\s\S]*?bottom: max\(20px, calc\(env\(safe-area-inset-bottom, 0px\) \+ 16px\)\) !important/);
  assert.match(refinements, /@media \(min-width: 769px\)[\s\S]*?html\[data-page\] \.btt-fab\s*\{[\s\S]*?right: max\(20px, env\(safe-area-inset-right, 0px\)\) !important/);
});

test('NITROUS floating controls remain within safe-area lanes and yield the sprayer at compact widths', () => {
  const chrome = fs.readFileSync(path.join(root, 'js', 'chrome.js'), 'utf8');
  const hazmatTag = html.match(/<button id="dt-corner-hazmat"[^>]*>/);
  const dockStyles = refinements.slice(refinements.lastIndexOf('/* NITROUS keeps MENU'));

  assert.ok(hazmatTag, 'NITROUS spray control exists');
  assert.doesNotMatch(hazmatTag[0], /\bhidden\b/);
  assert.match(dockStyles, /--dt-dock-left: max\(16px, env\(safe-area-inset-left, 0px\)\)/);
  assert.match(dockStyles, /--dt-dock-bottom: max\(14px, calc\(env\(safe-area-inset-bottom, 0px\) \+ 10px\)\)/);
  assert.match(dockStyles, /html\[data-page="dontoliver"\] #dt-dock\s*\{[\s\S]*?left: var\(--dt-dock-left\) !important;[\s\S]*?max-width: calc\(100vw - 24px/);
  assert.match(dockStyles, /html\[data-page="dontoliver"\] #dt-menu-pop\s*\{[\s\S]*?bottom: calc\(var\(--dt-dock-bottom\) \+ 58px\)/);
  assert.match(fxCss, /@media \(max-width: 768px\)[\s\S]*?html\[data-page="dontoliver"\] #dt-corner-hazmat:not\(\[hidden\]\)\s*\{[\s\S]*?display: block !important/);
  assert.doesNotMatch(dockStyles, /#dt-corner-hazmat:not\(\[hidden\]\)\s*\{\s*display: none/);
  assert.match(dockStyles, /#dt-corner-hazmat\.is-aside:not\(\[hidden\]\)\s*\{[\s\S]*?opacity: \.18 !important/);
  assert.match(chrome, /sprayer\.classList\.toggle\('is-aside', isNitrousPage && visible\)/);
  assert.match(chrome, /new MutationObserver\(update\)/);
  assert.doesNotMatch(refinements, /@media \(min-width: 769px\) and \(max-width: 1023px\) \{\s*\}/);
});

test('Discord dialog is click/tap-only and has no legacy hover, pinned, or full-card action', () => {
  assert.match(html, /id="discord-activity-trigger"[^>]*aria-controls="discord-activity-dialog"/);
  assert.match(popover, /dialog\.showModal\(\)/);
  assert.match(popover, /triggers\.forEach\(\(node\) => node\.addEventListener\('click'/);
  assert.match(popover, /window\.addEventListener\('loxdpsy:discord-presence', acceptPresence\)/);
  assert.match(popover, /window\.addEventListener\('loxdpsy:discord-connection', acceptConnection\)/);
  assert.doesNotMatch(popover, /pointerenter|pointerleave|hoverOpenTimer|hoverCloseTimer|data-open-mode.*hover|pinned|syncFromLiveCard|fullCardLink/);
  assert.match(popover, /dialog\.addEventListener\('cancel'/);
  assert.match(popover, /event\.target === dialog/);
});

test('Discord dialog follows each page theme, keeps readable contrast, and preserves the top-layer cursor', () => {
  const pages = ['genshin', 'skirk', 'asta', 'dontoliver', 'etherealmber'];
  for (const page of pages) {
    assert.match(refinements, new RegExp(`html\\[data-page="${page}"\\]`), `${page} has its own activity palette`);
    assert.match(refinements, new RegExp(`html\\[data-page="${page}"\\]\\[data-theme="dawn"\\]`), `${page} has a dedicated Dawn palette`);
  }

  const palettes = {
    'Genshin Night': cssBlock('html[data-page="genshin"]'),
    'Genshin Dawn': cssBlock('html[data-page="genshin"][data-theme="dawn"]'),
    'Skirk Void': cssBlock('html[data-page="skirk"]'),
    'Skirk Frost': cssBlock('html[data-page="skirk"][data-theme="dawn"]'),
    'Asta Grimoire': cssBlock('html[data-page="asta"]'),
    'Asta Manga': cssBlock('html[data-page="asta"][data-theme="dawn"]'),
    'Don Garage': cssBlock('html[data-page="dontoliver"]'),
    'Don Studio': cssBlock('html[data-page="dontoliver"][data-theme="dawn"]'),
    'Etherealmber Noir': cssBlock('html[data-page="etherealmber"]'),
    'Etherealmber Light': cssBlock('html[data-page="etherealmber"][data-theme="dawn"]'),
  };
  for (const [name, palette] of Object.entries(palettes)) {
    const primary = contrastRatio(cssToken(palette, 'activity-ink'), cssToken(palette, 'activity-surface'));
    const secondary = contrastRatio(cssToken(palette, 'activity-muted'), cssToken(palette, 'activity-raised'));
    const accent = contrastRatio(cssToken(palette, 'activity-accent'), cssToken(palette, 'activity-raised'));
    const secondaryAccent = contrastRatio(cssToken(palette, 'activity-accent-2'), cssToken(palette, 'activity-raised'));
    assert.ok(primary >= 7, `${name} primary contrast ${primary.toFixed(2)}:1 should exceed WCAG AAA for normal text`);
    assert.ok(secondary >= 4.5, `${name} secondary contrast ${secondary.toFixed(2)}:1 should exceed WCAG AA for normal text`);
    assert.ok(accent >= 4.5, `${name} accent contrast ${accent.toFixed(2)}:1 should exceed WCAG AA for normal text`);
    assert.ok(secondaryAccent >= 4.5, `${name} secondary accent contrast ${secondaryAccent.toFixed(2)}:1 should exceed WCAG AA for normal text`);
  }

  assert.match(refinements, /\.discord-dialog__panel\.gi-rpc\s*\{[\s\S]*?background: var\(--activity-surface\) !important/);
  assert.match(refinements, /\.discord-dialog__layout \.gi-rpc__presence\s*\{[\s\S]*?color-mix\(in srgb, var\(--activity-surface\)/);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__panel\.gi-rpc\s*\{[^}]*background:\s*var\(--activity-panel-bg\) !important/s);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__panel\.gi-rpc\s*\{[^}]*color:\s*var\(--activity-ink\) !important/s);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__presence\s*\{[^}]*background:\s*var\(--activity-presence-bg\) !important/s);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__panel\.gi-rpc \.gi-rpc__history-item\s*\{[^}]*background:\s*var\(--activity-raised\) !important/s);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__panel\.gi-rpc \.gi-rpc__act-eyebrow\s*\{[^}]*color:\s*var\(--activity-accent\) !important/s);
  assert.doesNotMatch(refinements, /\.discord-activity-dialog \.discord-dialog__panel\.gi-rpc \.gi-rpc__act-eyebrow\s*\{[^}]*background-color:/s);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__layout \.gi-rpc__status-dot\s*\{[^}]*border-color:\s*var\(--activity-surface\) !important/s);
  assert.match(refinements, /\.discord-activity-dialog \.discord-dialog__panel\.gi-rpc \.gi-rpc__history-status\[data-state="unavailable"\]\s*\{[^}]*var\(--activity-dnd-ink\)/s);
  assert.match(refinements, /\.discord-activity-dialog\[open\] > #gi-page-cursor/);
  assert.match(popover, /dialog\.appendChild\(cursor\)/);
  assert.match(popover, /document\.body\.appendChild\(cursor\)/);
  assert.doesNotMatch(refinements, /html\.discord-activity-open #gi-page-cursor\s*\{[\s\S]*?display: none/);
  assert.doesNotMatch(refinements, /discord-activity-open body \*[^\{]*\{\s*cursor: auto !important/);
});

test('shared reading colors, footer controls, and Etherealmber labels stay accessible across both themes', () => {
  const palettes = {
    'Genshin Night': cssLastBlock('html[data-page="genshin"]'),
    'Genshin Dawn': cssLastBlock('html[data-page="genshin"][data-theme="dawn"]'),
    'Skirk Void': cssLastBlock('html[data-page="skirk"]'),
    'Skirk Frost': cssLastBlock('html[data-page="skirk"][data-theme="dawn"]'),
    'Asta Grimoire': cssLastBlock('html[data-page="asta"]'),
    'Asta Manga': cssLastBlock('html[data-page="asta"][data-theme="dawn"]'),
    'Don Garage': cssLastBlock('html[data-page="dontoliver"]:not([data-theme="dawn"])'),
    'Don Studio': cssLastBlock('html[data-page="dontoliver"][data-theme="dawn"]'),
    'Etherealmber Noir': cssLastBlock('html[data-page="etherealmber"]'),
    'Etherealmber Light': cssLastBlock('html[data-page="etherealmber"][data-theme="dawn"]'),
  };

  for (const [name, palette] of Object.entries(palettes)) {
    const surface = cssToken(palette, 'footer-contrast-surface');
    for (const token of ['footer-ink', 'footer-muted', 'footer-link', 'footer-accent', 'footer-link-hover', 'text', 'dim', 'mute', 'ink-muted', 'gold', 'gold-bright', 'sky', 'sky-hi']) {
      const ratio = contrastRatio(cssToken(palette, token), surface);
      assert.ok(ratio >= 4.5, `${name} ${token} contrast ${ratio.toFixed(2)}:1 must meet WCAG AA`);
    }
    const hoverRatio = contrastRatio(cssToken(palette, 'footer-hover-ink'), cssToken(palette, 'footer-hover-bg'));
    const focusRatio = contrastRatio(cssToken(palette, 'ui-focus-ring'), surface);
    const separatorRatio = contrastRatio(cssToken(palette, 'footer-separator'), surface);
    assert.ok(hoverRatio >= 4.5, `${name} footer hover text contrast ${hoverRatio.toFixed(2)}:1 must meet WCAG AA`);
    assert.ok(focusRatio >= 3, `${name} focus ring contrast ${focusRatio.toFixed(2)}:1 must meet WCAG 2.2 non-text contrast`);
    assert.ok(separatorRatio >= 3, `${name} footer divider contrast ${separatorRatio.toFixed(2)}:1 must meet non-text contrast`);
  }

  const footerPaints = [
    'background: linear-gradient(180deg, #101726 0%, #0b101c 100%) !important;',
    'background: linear-gradient(180deg, #efe6d2 0%, #e5d8bc 100%) !important;',
    'radial-gradient(ellipse 60% 80% at 20% 0%, rgba(126,228,255,.10), transparent 60%)',
    'radial-gradient(ellipse 50% 70% at 85% 0%, rgba(169,154,255,.12), transparent 60%)',
    'repeating-linear-gradient(-45deg, rgba(196,0,2,.045) 0 10px, transparent 10px 22px)',
    'background: linear-gradient(180deg, #dfeefb 0%, #dcd9f5 100%) !important;',
    'background: #efe7d6 !important;',
    'background: #060607 !important;',
    'background: #f4f4f5 !important;',
    'background: rgba(235, 236, 232, .56) !important;',
    'background: rgba(10, 12, 16, .92) !important;',
  ];
  for (const paint of footerPaints) assert.ok(pagesCss.includes(paint), `Expected actual footer paint ${paint}`);
  assert.ok(refinements.includes('footer.footer .footer__top {\n  border-bottom-color: var(--footer-separator) !important;'));
  assert.ok(refinements.includes('footer.footer .footer__nav a {'));
  assert.ok(refinements.includes('footer.footer .footer__legal-btn {'));
  assert.ok(refinements.includes('footer.footer .footer__service-pill {\n  min-height: 32px;'));
  assert.match(html, /atlas-bento\.css\?v=97["']/);
  assert.match(html, /ui-refinements\.css\?v=132["']/);
  assert.ok(refinements.includes('min-height: 44px;\n    text-align: center;'));
  assert.match(palettes['Don Garage'], /color-scheme:\s*light;/);
  assert.match(palettes['Don Studio'], /color-scheme:\s*dark;/);
  assert.ok(atlasCss.includes('#etherealmber .eth-stat span { margin-top: 7px; color: var(--atlas-muted); font: 700 9px/1.35'));
  assert.ok(atlasCss.includes('#etherealmber .eth-stat span { font-size: 9px; letter-spacing: .025em; }'));
});

test('Discord presence and activity history run without the removed live card', () => {
  const history = fs.readFileSync(path.join(root, 'js', 'discord-activity-history.js'), 'utf8');
  assert.match(core, /function setupDiscordRpc\(\) \{[\s\S]*?const card = \$\('gi-rpc-card'\) \|\| \$\('discord-dialog-profile-card'\);[\s\S]*?const activityHistoryClient/);
  assert.doesNotMatch(core, /function setupDiscordRpc\(\) \{\s*const card = \$\('gi-rpc-card'\);\s*if \(!card\) return/);
  assert.match(core, /if \(card\) card\.setAttribute\('data-status'/);
  assert.match(core, /publishDiscordPresenceSnapshot\(d\)/);
  assert.match(core, /activityHistoryClient\.sync\(currentActivities\)/);
  assert.match(history, /getElementById\('gi-rpc-history'\)/);
  assert.match(history, /detailsEl\.addEventListener\('toggle'/);
  assert.match(history, /if \(detailsEl\.open[\s\S]*?load\(\)/);
});

test('Asta visual switcher removes the Unite merge pill and its dedicated stage', () => {
  const asta = fs.readFileSync(path.join(root, 'js', 'asta.js'), 'utf8');
  assert.doesNotMatch(html, /bc-unite-pill|bc-unite-merge-btn|bc-unite-stage/);
  assert.doesNotMatch(asta, /triggerUniteMerge|bc-unite-merge-btn|bc-unite-stage/);
  assert.match(html, /data-bc-vis="asta"/);
  assert.match(html, /data-bc-vis="liebe"/);
  assert.match(asta, /document\.querySelectorAll\('\.bc-vis-dot\[data-bc-vis\]'\)/);
  assert.match(asta, /function selectVisual\(key\)/);
});

test('intro replay keeps each page loader and mobile shortcut on the shared action', () => {
  const runtime = fs.readFileSync(path.join(root, 'js', 'runtime.js'), 'utf8');
  const loaders = {
    skirk: ['js/skirk-rift.js', '__giPlaySkirkRift'],
    asta: ['js/asta.js', '__giPlayAstaLoader'],
    dontoliver: ['js/nitrous.js', '__giPlayDonToliverLoader'],
    etherealmber: ['js/skirk-rift.js', '__giPlayAtlasLoader']
  };
  for (const [page, [file, hook]] of Object.entries(loaders)) {
    assert.match(core, new RegExp(`page === '${page}'[\\s\\S]*?window\\.${hook}`));
    assert.match(fs.readFileSync(path.join(root, file), 'utf8'), new RegExp(`window\\.${hook} =`));
  }
  assert.match(html, /js\/paimon-loader\.js\?v=1/);
  assert.match(html, /if \(page === 'genshin' && !reduceMotion\) root\.classList\.add\('is-loading'\)/);
  assert.match(core, /return window\.__giReplayPaimonLoader\(\)/);
  assert.match(core, /target === 'genshin'[\s\S]*?window\.__giPlayPaimonTransition/);
  assert.match(paimonLoader, /window\.__giReplayPaimonLoader = replayLoader/);
  assert.match(paimonLoader, /root\.classList\.contains\('is-loading'\)[\s\S]*?startLoader\(\)/);
  assert.match(runtime, /deskIntro && deskIntro\.click\) deskIntro\.click\(\)/);
});

test('tablet handbook chapter title and controls share one line while the book stays full-width through 960px', () => {
  const chapterRow = refinements.slice(refinements.lastIndexOf('/* Keep the chapter heading and its controls on one shared line'));
  assert.match(chapterRow, /@media \(min-width: 761px\) and \(max-width: 1180px\)[\s\S]*?\.gi-advbook__topbar\s*\{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) auto !important/);
  assert.match(chapterRow, /\.gi-advbook__toptools\s*\{[\s\S]*?grid-column: 2 !important;[\s\S]*?flex-wrap: nowrap !important/);
  assert.match(chapterRow, /\.gi-subpills,[\s\S]*?#adv-subpills:not\(\[hidden\]\)\s*\{[\s\S]*?flex-wrap: nowrap !important/);

  const tabletBookStart = genshinCss.indexOf('@media (max-width:960px){');
  const tabletBookEnd = genshinCss.indexOf('@media (max-width:640px){', tabletBookStart);
  const tabletBook = genshinCss.slice(tabletBookStart, tabletBookEnd);
  assert.match(tabletBook, /\.gi-advbook-outer\s*\{[^}]*flex-direction:column !important;[^}]*align-items:stretch !important/);
  assert.match(tabletBook, /\.gi-advbook__tabs\s*\{[^}]*width:100% !important;[^}]*max-width:100% !important/);
  assert.match(tabletBook, /\.gi-advbook__cover\s*\{[^}]*width:100% !important;[^}]*box-sizing:border-box !important/);
});

test('all five page canvases use the same desktop content rail and mobile gutters', () => {
  const sharedRail = refinements.slice(refinements.lastIndexOf('/* One shared content rail keeps the Genshin'));
  for (const selector of [
    '#top > .hero__inner', '#etherealmber > .wrap', 'html[data-page="dontoliver"] #dontoliver > .dt-wrap', '#skirk > .wrap', '#asta > .wrap'
  ]) assert.ok(sharedRail.includes(selector), `${selector} uses the shared page rail`);
  assert.match(sharedRail, /width:min\(100% - clamp\(48px, 6vw, 96px\), var\(--maxw\)\) !important/);
  assert.match(sharedRail, /padding-inline:max\(16px, env\(safe-area-inset-left, 0px\)\) max\(16px, env\(safe-area-inset-right, 0px\)\) !important/);
});

test('Discord dialog publishes live Lanyard details and renders multiple activity records', () => {
  assert.match(popover, /loxdpsy:discord-presence/);
  assert.match(popover, /loxdpsy:discord-connection/);
  assert.match(popover, /renderExtraActivities/);
  assert.match(popover, /secondaryArt/);
  assert.match(popover, /renderPrimaryTiming/);
  assert.match(core, /publishDiscordPresenceSnapshot\(d\)/);
  assert.match(core, /selectedActIdx = \(selectedActIdx - 1 \+ currentActivities\.length\) % currentActivities\.length;[\s\S]*?paintSelectedActivity\(lastLivePayload\);[\s\S]*?publishDiscordPresenceSnapshot\(lastLivePayload\);/);
  assert.match(core, /selectedActIdx = \(selectedActIdx \+ 1\) % currentActivities\.length;[\s\S]*?paintSelectedActivity\(lastLivePayload\);[\s\S]*?publishDiscordPresenceSnapshot\(lastLivePayload\);/);
  assert.match(core, /secondaryArt:\s*item\.smallImg/);
  assert.match(core, /joinable:\s*Boolean\(item\.joinable\)/);
});

test('Genshin clock readouts stay separated and the complete UTC/timezone label remains visible', () => {
  assert.match(html, /tclock__readout--current/);
  assert.match(html, /tclock__readout--target/);
  assert.match(core, /return city \+ ' · ' \+ utcTag;/, 'the timezone chip avoids duplicating the already-visible clock time');
  assert.match(pagesCss, /\.tclock__tz\s*\{[\s\S]*?white-space:\s*normal;[\s\S]*?overflow:\s*visible;[\s\S]*?text-overflow:\s*clip;/);
  const timezoneStyles = pagesCss.match(/\.tclock__tz\s*\{([^}]*)\}/);
  assert.ok(timezoneStyles, 'base clock timezone style exists');
  assert.doesNotMatch(timezoneStyles[1], /white-space:\s*nowrap|overflow:\s*hidden|text-overflow:\s*ellipsis/);
  assert.match(refinements, /\.hero__crest \.tclock\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(refinements, /\.hero__crest \.tclock__wheel\s*\{[\s\S]*?width: min\(330px, 82vw, 100%\) !important;[\s\S]*?max-width: 100% !important/);
  assert.match(refinements, /\.hero__crest \.tclock__readout > \.tclock__tz\s*\{[\s\S]*?grid-column: 1 \/ -1 !important;[\s\S]*?overflow-wrap: anywhere !important/);
  assert.match(refinements, /@media \(min-width: 861px\) and \(max-width: 1020px\)[\s\S]*?\.hero__grid\s*\{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) minmax\(350px, \.72fr\) !important/);
  assert.match(refinements, /@media \(min-width:\s*1200px\)[\s\S]*?\.hero__crest \.tclock__wheel/);
});

test('custom cursor stays visible and is reparented into the Discord modal top layer', () => {
  assert.match(html, /id="gi-page-cursor"/);
  assert.match(refinements, /#gi-page-cursor\.gi-ptr\.is-visible\s*\{[\s\S]*?opacity:\s*1 !important/);
  assert.match(popover, /setDialogCursorMode\(true\)/);
  assert.match(popover, /setDialogCursorMode\(false\)/);
  assert.match(popover, /dialog\.appendChild\(cursor\)/);
  assert.match(popover, /document\.body\.appendChild\(cursor\)/);
  assert.match(refinements, /\.discord-activity-dialog\[open\] > #gi-page-cursor/);
  assert.match(cursorJs, /dialog\.appendChild\(wrap\)/);
  assert.match(cursorJs, /const HOVER_SEL = '[^'\n]*\[tabindex\]:not\(#gi-advbook-outer\)'/);
  assert.doesNotMatch(refinements, /html\.discord-activity-open #gi-page-cursor\s*\{[\s\S]*?display: none !important/);
  assert.doesNotMatch(refinements, /html\.discord-activity-open body \*,[\s\S]*?cursor: auto !important/);
  assert.match(refinements, /\.discord-dialog__activity-list\s*\{[\s\S]*?max-height: none !important;[\s\S]*?overflow: visible !important/);
  assert.match(fs.readFileSync(path.join(root, 'js', 'cursor.js'), 'utf8'), /root\.classList\.add\('gi-ptr-live'\)/);
});

test('compact desktop header preserves the wordmark and exposes a single-line Discord activity chip', () => {
  const desktopLayout = refinements.slice(refinements.lastIndexOf('/* Desktop floating header:'));
  const compact = refinements.slice(refinements.lastIndexOf('/* Minimized means the page tabs fold away'));
  assert.match(desktopLayout, /\.nav__inner\s*\{[\s\S]*?width: 100% !important;[\s\S]*?max-width: 100% !important;[\s\S]*?justify-content: space-between !important/);
  assert.match(desktopLayout, /\.brand\s*\{[\s\S]*?flex: 0 0 auto !important;[\s\S]*?min-width: max-content !important/);
  assert.match(desktopLayout, /\.nav__page-tabs\s*\{[\s\S]*?flex: 1 1 auto !important;[\s\S]*?min-width: 0 !important/);
  assert.match(compact, /\.nav__page-tabs\s*\{[\s\S]*?width: 0 !important;[\s\S]*?max-width: 0 !important/);
  assert.match(compact, /\.nav__inner\s*\{[\s\S]*?width: 100% !important;[\s\S]*?justify-content: space-between !important/);
  assert.match(compact, /transform: translateX\(-50%\) !important;/);
  assert.match(compact, /\.burger\s*\{\s*display: none !important/);
  assert.match(compact, /\.brand__stack,[\s\S]*?\.brand__word\s*\{[\s\S]*?min-width: max-content !important;[\s\S]*?white-space: nowrap !important/);
  assert.match(compact, /\.nav__discord-btn\.has-activity\s*\{[\s\S]*?width: clamp\(156px, 26vw, 244px\) !important;[\s\S]*?flex: 0 1 auto !important/);
  assert.match(compact, /\.nav__discord-btn\.has-activity \.nav__discord-activity\s*\{[\s\S]*?display: block !important;[\s\S]*?flex: 1 1 auto !important/);
  assert.match(compact, /\.nav__discord-player,[\s\S]*?\.nav__discord-dot\s*\{\s*display: none !important/);
  assert.match(popover, /node\.classList\.toggle\('has-activity', Boolean\(statusAndActivity\)\)/);
});

test('the compact icon-only Discord launcher has no persistent circular outline', () => {
  assert.match(refinements, /html header\.nav#site-nav\.is-compact:not\(\.is-peek\) \.nav__discord-btn:not\(\.has-activity\),[\s\S]*?\.nav__discord-btn:not\(\.has-activity\):focus-visible\s*\{[^}]*border:0 !important;[^}]*background:transparent !important;[^}]*box-shadow:none !important/);
  assert.match(refinements, /nav__discord-btn:not\(\.has-activity\)/);
});

test('Discord topbar hover feedback keeps its pointer hitbox stationary', () => {
  const baseRule = refinements.match(/header\.nav#site-nav \.nav__discord-btn\s*\{([^}]*)\}/);
  const hoverRule = refinements.match(/header\.nav#site-nav \.nav__discord-btn:hover,\s*header\.nav#site-nav \.nav__discord-btn:focus-visible\s*\{([^}]*)\}/);
  assert.ok(baseRule, 'expected the shared Discord launcher rule');
  assert.ok(hoverRule, 'expected the shared Discord hover/focus rule');
  assert.doesNotMatch(baseRule[1], /transition:[^;]*\btransform\b/i);
  assert.match(hoverRule[1], /transform:\s*none !important;/);
  assert.doesNotMatch(hoverRule[1], /translate|scale|rotate/i);
  assert.ok(html.includes('css/ui-refinements.css?v=132'), 'the clipping fix must bypass cached stylesheets');
});

test('hovering or focusing Discord preserves the minimized header and stable activity hit area', () => {
  const targetStyles = refinements.slice(refinements.lastIndexOf('/* Minimized means the page tabs fold away'));
  assert.match(core, /nav\.addEventListener\('pointerover',[\s\S]*?pointerOnDiscord = isDiscordTarget/);
  assert.match(core, /nav\.addEventListener\('pointerdown',[\s\S]*?syncDiscordTarget\(false\)/);
  assert.match(core, /nav\.addEventListener\('focusin',[\s\S]*?focusOnDiscord = isDiscordTarget/);
  assert.match(core, /nav\.classList\.toggle\('is-discord-target', targeted\)/);
  assert.match(core, /pointerOnDiscord \|\| focusOnDiscord \|\| isDiscordApproach\(event\)/);
  assert.match(core, /approachBottom = Math\.max\(68, rect\.bottom \+ 24\)/);
  assert.match(targetStyles, /is-compact:not\(\.is-peek\)[^{}]*\.nav__page-tabs\s*\{[\s\S]*?width: 0 !important;[\s\S]*?pointer-events: none !important/);
  assert.match(targetStyles, /is-compact:not\(\.is-peek\)[^{}]*\.nav__discord-btn\.has-activity\s*\{[\s\S]*?width: clamp\(156px, 26vw, 244px\) !important;[\s\S]*?height: 34px !important/);
  assert.match(targetStyles, /is-compact:not\(\.is-peek\)[^{}]*\.nav__discord-player,[\s\S]*?display: none !important/);
  assert.match(targetStyles, /is-compact\.is-discord-target[^{}]*\.nav__discord-activity\.is-marquee[^{}]*\{[^}]*animation: discordTopbarActivityMarquee 12s linear infinite !important/);
  assert.doesNotMatch(targetStyles, /is-discord-target[^{}]*\.nav__discord-btn\.has-player\s*\{[^}]*grid-template-columns/);
  assert.doesNotMatch([baseCss, genshinCss, pagesCss, atlasCss, fxCss, refinements].join(''), /header\.nav#site-nav\.is-compact:hover \.nav__discord-btn\.has-player/);
  assert.match(refinements, /is-compact:not\(\.is-peek\)/);
  assert.doesNotMatch(core, /is-discord-preview/);
  assert.match(popover, /const TRIGGER_TOOLTIP = 'Open Discord activity';/);
  assert.match(popover, /node\.setAttribute\('data-tip', TRIGGER_TOOLTIP\)/);
  assert.match(html, /id="discord-activity-trigger"[^>]*data-tip="Open Discord activity"/);
});

test('activity changes and ends animate in the active page palette with reduced-motion support', () => {
  assert.match(popover, /function triggerActivitySignature\(snapshot, selected\)/);
  assert.match(popover, /animateTriggerActivity\(nextTriggerActivityKey \? 'changed' : 'ended'\)/);
  assert.match(popover, /node\.classList\.add\(motionClass\)/);
  assert.match(refinements, /\.nav__discord-btn\.is-activity-changing::after/);
  assert.match(refinements, /\.nav__discord-btn\.is-activity-ended::after/);
  assert.match(refinements, /--discord-activity-halo: color-mix\(in srgb, var\(--activity-accent\) 42%, transparent\)/);
  assert.match(refinements, /--discord-activity-halo: color-mix\(in srgb, var\(--activity-accent-2\) 34%, transparent\)/);
  assert.match(refinements, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.nav__discord-btn\.is-activity-changing::after[\s\S]*?animation: none !important/);
  for (const page of ['genshin', 'skirk', 'asta', 'dontoliver', 'etherealmber']) {
    assert.match(cssBlock(`html[data-page="${page}"]`), /--activity-accent:/, `${page} Night palette drives the activity transition`);
    assert.match(cssBlock(`html[data-page="${page}"][data-theme="dawn"]`), /--activity-accent:/, `${page} Dawn palette drives the activity transition`);
  }
});

test('Discord activity art appears in the compact header and long labels marquee in the expanded header', () => {
  const compactStyles = refinements.slice(refinements.lastIndexOf('/* Compact desktop topbar:'));
  const previewStyles = refinements.slice(refinements.lastIndexOf('/* Recent Discord artwork'));
  assert.ok(html.includes('<img class="nav__discord-thumb" id="nav-discord-art"'));
  assert.ok(html.includes('<span class="nav__discord-activity-track">'));
  assert.ok(html.includes('<span class="nav__discord-activity-copy" aria-hidden="true"></span>'));
  assert.ok(html.includes('discord-activity-popover.js?v=114'));
  assert.match(popover, /updateTriggerArt\(artSrc \|\| cleanHttpsUrl\(primary\.secondaryArt\)\)/);
  assert.match(popover, /renderTriggerActivity\(activity, statusAndActivity\)/);
  assert.match(popover, /node\.classList\.toggle\('is-marquee', label\.length >= 18\)/);
  assert.match(previewStyles, /nav__discord-btn\.has-art \.nav__discord-thumb:not\(\[hidden\]\)\s*\{\s*display: block !important/);
  assert.match(previewStyles, /nav__discord-activity\.is-marquee \.nav__discord-activity-track\s*\{[\s\S]*?animation: discordTopbarActivityMarquee 12s linear infinite/);
  assert.ok(compactStyles.includes('.nav__discord-activity,'));
  assert.ok(compactStyles.includes('display: none !important;'));
  assert.match(previewStyles, /prefers-reduced-motion: reduce\)[\s\S]*?nav__discord-activity\.is-marquee \.nav__discord-activity-track\s*\{[\s\S]*?animation: none !important/);
});

test('expanded Discord music timing stays directly beneath its activity title and the narrow desktop header protects the brand', () => {
  const triggerStart = html.indexOf('<button class="nav__discord-btn" id="discord-activity-trigger"');
  const triggerEnd = html.indexOf('</button>', triggerStart);
  const trigger = html.slice(triggerStart, triggerEnd);
  const detailsStart = trigger.indexOf('<span class="nav__discord-details">');
  const activityStart = trigger.indexOf('id="nav-discord-activity"');
  const playerStart = trigger.indexOf('id="nav-discord-player"');
  assert.ok(detailsStart >= 0 && activityStart > detailsStart && playerStart > activityStart, 'activity copy precedes progress inside a shared details lane');
  assert.match(refinements, /\.nav__discord-btn\.has-player \.nav__discord-details\s*\{[^}]*grid-column:2 !important;[^}]*grid-row:1 !important;[^}]*flex-direction:column !important;[^}]*justify-content:center !important/);
  assert.match(refinements, /\.nav__discord-btn\.has-player \.nav__discord-activity\s*\{[^}]*order:0 !important/);
  assert.match(refinements, /\.nav__discord-btn\.has-player \.nav__discord-player\s*\{[^}]*order:1 !important/);
  assert.match(refinements, /grid-template-columns:auto minmax\(8px,1fr\) auto/);
  assert.match(refinements, /\.nav__discord-player-track\s*\{[^}]*min-width:8px/);

  const narrowDesktop = refinements.slice(refinements.lastIndexOf('/* Narrow desktop widths'));
  assert.match(narrowDesktop, /@media \(min-width:769px\) and \(max-width:900px\)/);
  assert.match(narrowDesktop, /@media \(min-width:769px\) and \(max-width:1040px\)/);
  assert.match(narrowDesktop, /header\.nav#site-nav\s*\{[^}]*width:min\(980px, calc\(100vw - 24px\)\) !important/);
  assert.match(narrowDesktop, /\.nav__inner\s*\{[^}]*justify-content:space-between !important/);
  assert.match(narrowDesktop, /\.nav__page-tabs\s*\{[^}]*flex:0 0 auto !important;[^}]*width:max-content !important;[^}]*min-width:max-content !important;[^}]*margin:0 !important;[^}]*justify-content:flex-start !important/);
  assert.match(narrowDesktop, /nav__page-tabs \.page-tab\s*\{[^}]*font-size:9\.4px !important/);
  assert.match(narrowDesktop, /nav__discord-btn\.has-player\s*\{[^}]*min-width:min\(180px,24vw\) !important;[^}]*max-width:min\(230px,29vw\) !important/);
  assert.match(narrowDesktop, /nav__discord-btn\.has-activity \.nav__discord-activity\s*\{[^}]*max-width:min\(150px,19vw\) !important/);
  assert.match(refinements, /\.brand__stack,[\s\S]*?\.brand__word\s*\{[\s\S]*?white-space: nowrap !important/);
});

test('expanded Discord launcher presents accessible music timing in each active page palette', () => {
  assert.match(html, /id="nav-discord-player"[^>]*aria-hidden="true" hidden/);
  assert.match(html, /id="nav-discord-player-track"/);
  assert.match(popover, /function renderTriggerPlayer\(activity\)/);
  assert.match(popover, /isMusicActivity\(activity\)/);
  assert.match(popover, /renderTriggerPlayer\(primary\)/);
  assert.match(popover, /music playback ' \+ timing\.elapsedText \+ ' of ' \+ timing\.totalText/);
  assert.match(popover, /window\.setInterval\(\(\) => \{[\s\S]*?renderTriggerPlayer\(activity\)/);
  assert.match(refinements, /\.nav__discord-player-track > span\s*\{[\s\S]*?background:var\(--activity-accent\)/);
  assert.match(refinements, /\.nav__discord-player\s*\{[\s\S]*?color:var\(--activity-muted\)/);
  assert.match(refinements, /@media \(max-width:768px\)[\s\S]*?\.nav__discord-btn\.has-player\s*\{[\s\S]*?grid-template-rows/);
  assert.match(refinements, /is-compact:not\(\.is-peek\) \.nav__discord-player,\s*header\.nav#site-nav\.is-compact:not\(\.is-peek\) \.nav__discord-dot\s*\{\s*display:none !important/);
  assert.match(refinements, /prefers-reduced-motion:reduce\)[\s\S]*?\.nav__discord-player-track > span\s*\{\s*transition:none !important/);
});

test('Skirk roadmap reflects the crowned Burst and adds account-based squad upgrades', () => {
  assert.match(html, /aria-label="3 of 4 milestones complete"/);
  assert.match(html, /aria-valuemax="4" aria-valuenow="3" aria-valuetext="3 of 4 complete"/);
  assert.match(html, /3 \/ 4 Complete/);
  assert.match(html, /width:75%/);
  assert.match(html, /<strong>Crown Elemental Burst<\/strong>[\s\S]*?Lv\. 10 crowned/);
  assert.match(html, /BURST &middot; CROWNED LV\. 10/);
  assert.match(html, /2 \/ 11 \/ 10 &middot; 2 Crowns/);
  assert.doesNotMatch(html, /Crown Burst \(9|BURST &middot; LV\. 9|Talents 2 \/ 10 \/ 9/);
  const squadPlan = html.slice(html.indexOf('<section class="skirk-team-upgrades"'), html.indexOf('</section>', html.indexOf('<section class="skirk-team-upgrades"')));
  assert.match(squadPlan, /Furina[\s\S]*?54\.5% CR[\s\S]*?209\.8% ER/);
  assert.match(squadPlan, /Escoffier[\s\S]*?Raise Elemental Burst from Lv\. 8 to Lv\. 10/);
  assert.match(squadPlan, /Vodyanitsa[\s\S]*?Burst Lv\. 7 toward Lv\. 9/);
  assert.match(genshinCss, /html\[data-theme="dawn"\] \.skirk-team-upgrades/);
  assert.match(genshinCss, /@media \(max-width: 520px\)[\s\S]*?\.skirk-team-upgrades__grid\{ grid-template-columns:minmax\(0,1fr\); \}/);
  assert.match(core, /const skirk = byName\('Skirk',[\s\S]*?tQ: 10/);
  assert.match(core, /skirk-talents-tag'\)\.textContent = 'Talents ' \+ talentLabel/);
});

test('the wish archive table fits each book page without horizontal scrolling', () => {
  assert.match(html, /class="wish-table wish-table--era" aria-label="Major version cycle wish totals"/);
  assert.match(html, /title="Number of 42-day patches" aria-label="Number of 42-day patches">Patch<\/th>/);
  assert.match(core, /\{ t: 'Selected Total \(Est\. Wishes\)', span: 2, label: true \}/);
  assert.match(core, /if \(v\.span\) td\.colSpan = v\.span/);
  const layoutStart = genshinCss.indexOf('/* Wish Planner spread and archive tables: fit the book pages without horizontal scrolling. */');
  const layoutEnd = genshinCss.indexOf('/* Skirk squad snapshot now reflects the synced showcase and the live DPS model. */', layoutStart);
  const wishLayout = genshinCss.slice(layoutStart, layoutEnd);

  assert.ok(layoutStart >= 0 && layoutEnd > layoutStart, 'wish spread layout overrides are present');
  assert.match(wishLayout, /overflow-x:hidden !important/);
  assert.doesNotMatch(wishLayout, /overflow-x:auto|min-width:\s*(?:460|644)px/);
  assert.match(wishLayout, /table-layout:fixed !important;\s*width:100% !important;\s*min-width:0 !important/);
  assert.match(wishLayout, /#wpanel-patch \.wish-table td:nth-child\(6\),[\s\S]*?width:14% !important/);
  assert.match(wishLayout, /#wpanel-patch \.wish-source-name,[\s\S]*?white-space:normal !important;[\s\S]*?overflow-wrap:anywhere/);
  assert.match(wishLayout, /#wpanel-patch \.wish-cat-pill,[\s\S]*?max-width:100%;[\s\S]*?font-size:7\.2px !important/);
  assert.match(core, /tdN\.className = 'wish-source-name';[\s\S]*?tdN\.title = s\.name/);
  assert.match(core, /pill\.textContent = s\.cat;\s*pill\.title = s\.cat/);
  assert.match(wishLayout, /#wpanel-overall \.wish-table th:nth-child\(4\),[\s\S]*?width:12% !important/);
  assert.match(wishLayout, /#wpanel-overall \.wish-era-title,[\s\S]*?white-space:normal !important;[\s\S]*?overflow-wrap:anywhere/);
  assert.match(core, /sm\.title = sm\.textContent/);
  assert.match(wishLayout, /tfoot td\.wish-total-label,[\s\S]*?width:36% !important;[\s\S]*?text-align:left !important/);
  assert.match(baseCss, /#wpanel-patch \.wish-table,\s*#wpanel-overall \.wish-table\{table-layout:fixed !important;width:100% !important;min-width:0 !important\}/);
  assert.match(baseCss, /#wpanel-patch \.wish-src-table-wrap, #wpanel-overall \.wish-src-table-wrap\{overflow-x:hidden !important\}/);
  assert.match(genshinCss, /@media \(max-width:1020px\)[\s\S]*?#wpanel-overall:not\(\[hidden\]\)\{ grid-template-columns:minmax\(0,1fr\) !important; \}/);
  assert.match(genshinCss, /#era-compare-chart \.wchart-row\{[\s\S]*?minmax\(0,1fr\)/);
});

test('Wish Planner puts estimate toggles before disclosures and keeps the rules link readable in Dawn', () => {
  const plannerStart = html.indexOf('<div class="wish-panel" id="wpanel-planner"');
  const plannerEnd = html.indexOf('<!-- TAB 2: By Patch Breakdown -->', plannerStart);
  const planner = html.slice(plannerStart, plannerEnd);
  const controlsAt = planner.indexOf('<div class="wfield-checks">');
  const forecastDisclosureAt = planner.indexOf('<details class="wish-disclosure wish-disclosure--forecast">');
  const wishLayout = genshinCss.slice(
    genshinCss.indexOf('/* Wish Planner spread and archive tables: fit the book pages without horizontal scrolling. */'),
    genshinCss.indexOf('/* Skirk squad snapshot now reflects the synced showcase and the live DPS model. */')
  );

  assert.ok(plannerStart >= 0 && plannerEnd > plannerStart, 'planner markup is present');
  assert.ok(controlsAt >= 0 && forecastDisclosureAt > controlsAt, 'primary estimate toggles precede the long forecast note');
  assert.match(planner, /<details class="wish-disclosure wish-disclosure--forecast">\s*<summary>Forecast assumptions &amp; privacy<\/summary>/);
  assert.match(planner, /<details class="wish-disclosure wish-disclosure--odds">\s*<summary>Odds model &amp; limitations<\/summary>/);
  assert.match(planner, /<option value="now"[^>]*>Now · 0d<\/option>/);
  assert.match(planner, /<option value="2p"[^>]*>2 patches · 84d<\/option>/);
  assert.match(planner, /<option value="3p"[^>]*>3 patches · 126d<\/option>/);
  assert.match(planner, /<option value="char"[^>]*aria-label="Character Event Wish; hard pity at 90">Character · 90 max<\/option>/);
  assert.match(planner, /<option value="full"[^>]*aria-label="Full clear; Abyss 36 stars, Theater Act 10, Stygian Stage 3">Full · 36★<\/option>/);
  assert.match(planner, /<span id="pk-pity-breakdown-compact" aria-hidden="true">0 pulls \+ 0 pity<\/span>/);
  assert.match(planner, /<span class="sr-only" id="pk-pity-breakdown-accessible">0 projected pulls plus 0 starting pity; pity resets at each 5-Star\.<\/span>/);
  assert.match(planner, /id="wish-autosync-note"[\s\S]*?Balance and pity are manual and saved locally/);
  assert.match(planner, /id="wish-odds-note"[\s\S]*?<a class="wish-odds-link" href="https:\/\/genshin\.hoyoverse\.com\/en\/news\/detail\/125274"/);
  assert.doesNotMatch(planner, /<details[^>]*\sopen(?:\s|>)/);
  assert.match(wishLayout, /html\[data-theme="dawn"\] #wpanel-planner \.wish-odds-link:is\(:link, :visited, :hover, :active, :focus\)/);
  assert.match(wishLayout, /color:#174b7d !important/);
  assert.match(wishLayout, /#wpanel-planner \.wish-disclosure > summary[\s\S]*?min-height:28px/);
  assert.match(wishLayout, /#wpanel-planner \.wish-disclosure > summary:focus-visible[\s\S]*?outline:2px solid #174b7d/);
  assert.match(wishLayout, /#advpane-8:not\(\[hidden\]\) #wpanel-planner \.wfield-checks[\s\S]*?margin:2px 0 0 !important/);
  assert.ok(contrastRatio('#174b7d', '#f8f3e8') >= 4.5, 'the light-theme link color meets WCAG AA on the planner disclosure surface');
});

test('wish planner labels projections and odds honestly and discloses archive normalization', () => {
  assert.match(html, /Forecast &middot; Balance Is Manual/);
  assert.match(html, /<strong>Forecast rules:<\/strong> Balance and pity are manual and saved locally/);
  assert.match(html, /Only community-listed active codes with a future expiry are counted, assuming they are unredeemed/);
  assert.match(html, /HoYoverse redemption is not independently verified/);
  assert.match(html, /Custom and 2\/3-patch windows use planning estimates of about 5,100 event\/quest Primogems and up to 2,250 endgame Primogems per 42 days/);
  assert.match(html, /Profile mode linearly scales assumed maxima of 800 Abyss, 1,000 Theater, and 450 Stygian Primogems/);
  assert.match(html, /Welkin\/BP add-ons normalize every patch to 42 days/);
  assert.match(html, /Estimated pity-based acquisition odds/);
  assert.match(html, /do not simulate Capturing Radiance/);
  assert.match(html, /path points expire when the weapon banner changes/i);
  assert.match(core, /Not Guaranteed \(37\.5% target\)/);
  assert.match(core, /37\.5% target chance on the next 5-Star/);
  assert.match(core, /notGuaranteedOption\.setAttribute\('aria-label', notGuaranteedOption\.title\)/);
  assert.match(core, /guaranteedOption\.setAttribute\('aria-label', guaranteedOption\.title\)/);
  assert.match(core, /pity resets at each 5-Star/);
  assert.match(core, /compactBreakdown\.textContent = `\$\{fmtNum\(curW\)\} pulls \+ \$\{inp\.pity\} pity`/);
  assert.match(core, /accessibleBreakdown\.textContent = `\$\{fmtNum\(curW\)\} projected pulls plus \$\{inp\.pity\} starting pity; pity resets at each 5-Star\.`/);
  assert.match(core, /function computeEstimatedPityOdds\(/);
  assert.doesNotMatch(core, /function computeExactPityOdds\(/);
  assert.match(core, /function getCommunityListedCodePrimogems\(/);
  assert.match(core, /horizons\.bannerDateIsEstimated/);
  assert.match(core, /horizons\.fullPatchDateIsEstimated/);
  assert.match(html, /option value="phase1" id="wi-opt-p1"[^>]*>Current Phase 1/);
  assert.match(html, /option value="fullpatch" id="wi-opt-full" selected[^>]*>Full Current Version/);
  assert.match(core, /setHorizonOption\([\s\S]*?`Full v\$\{currentVersionLabel\} · \$\{fullEstimate\}\$\{fullLeft\}d`/);
  assert.match(core, /option\.title = description/);
  assert.match(core, /option\.setAttribute\('aria-label', description\)/);
  assert.match(core, /patchId: String\(CONFIG\.currentVersion \|\| CONFIG\.wishPatches/);
  assert.doesNotMatch(core, /73p1|73full/);
  assert.match(core, /String\(codesData\?\.codesStatus \|\| ''\)\.toLowerCase\(\) !== 'active'/);
  assert.match(core, /expiryMs <= nowMs/);
});

test('tapping a Skirk squad card opens the tapped teammate’s synced character sheet', () => {
  const skirkPage = core.slice(core.indexOf('function setupSkirkPage'), core.indexOf('const DISCORD_RPC_CONFIG'));
  const cardsStart = skirkPage.indexOf('const tGrid = $(\'skirk-team-grid\')');
  const cardsEnd = skirkPage.indexOf('// Playstyle dual-stance tabs', cardsStart);
  const squadCards = skirkPage.slice(cardsStart, cardsEnd);

  assert.match(html, /Tap a teammate to open their synced profile/);
  assert.match(squadCards, /btn\.addEventListener\('click', \(\) => \{\s*if \(typeof window\.openGenshinCharScreen === 'function'\) \{\s*window\.openGenshinCharScreen\(m\.name, 'attributes'\);\s*\}\s*\}\);/);
  assert.match(squadCards, /btn\.title = `Open \$\{m\.name\}'s synced character profile`;/);
  assert.doesNotMatch(squadCards, /ptab-genshin|enka-showcase-wrap|scrollIntoView/);
});

test('Skirk cards and DPS summary follow synced Enka levels, talents, stats, and the active rotation model', () => {
  assert.match(html, /Each card uses the latest saved public Enka showcase for level, constellation, talents, and combat stats/);
  assert.match(html, /id="skirk-hero-set-name"/);
  assert.match(html, /id="skirk-team-dps-value"/);
  assert.match(html, /id="skirk-team-dps-breakdown"/);
  assert.match(html, /id="skirk-team-dps-refresh"/);
  assert.match(html, /Reload Enka preset/);
  assert.match(html, /Calculator estimate only—not recorded in-game DPS/);
  assert.match(core, /21 Skirk Flash normal hits and 3 charged hits/);
  assert.doesNotMatch(core, /Skirk E -> Q\(Extinction/);
  assert.match(core, /accountRecordAvailable: enkaNames\.has\(name\.toLowerCase\(\)\)/);
  assert.match(core, /no saved Enka showcase data for/);
  assert.match(core, /window\.__LOXDPSY_TEAM_DPS_SNAPSHOT = dpsSnapshot/);
  assert.match(core, /loxdpsy:team-dps-updated/);
  assert.match(core, /renderTeamDpsSnapshot\(window\.__LOXDPSY_TEAM_DPS_SNAPSHOT\)/);
  assert.match(core, /skirk-mate__meta/);
  assert.match(core, /live\.weapon\?\.name/);
});

test('Skirk showcase and squad stats are sourced from available synced Enka records, never stale numeric fallbacks', () => {
  const records = readShowcaseRecords();
  const byName = new Map(records.map((record) => [String(record.name || '').toLowerCase(), record]));
  const squad = ['Skirk', 'Furina', 'Escoffier', 'Vodyanitsa'];
  for (const name of squad) {
    const record = byName.get(name.toLowerCase());
    assert.ok(record, `${name} must have a saved Enka showcase record`);
    assert.ok(Number.isInteger(record.level) && record.level >= 1 && record.level <= 100, `${name} level is synced`);
    assert.ok(Number.isInteger(record.constellation) && record.constellation >= 0, `${name} constellation is synced`);
    assert.match(record.talents, /^\d+\s*\/\s*\d+\s*\/\s*\d+$/, `${name} talents are synced`);
    assert.ok(record.weapon && Number.isInteger(record.weapon.level) && Number.isInteger(record.weapon.refinement), `${name} weapon data is synced`);
    assert.ok(Number.isFinite(record.atk) && Number.isFinite(record.cr) && Number.isFinite(record.cd), `${name} combat stats are synced`);
  }
  const skirkPage = core.slice(core.indexOf('function setupSkirkPage'), core.indexOf('const DISCORD_RPC_CONFIG'));
  assert.match(skirkPage, /const sk = scList\.find\(\(c\) => c && c\.name === 'Skirk'\)/);
  assert.match(skirkPage, /accountNumber\(sk\.level\)/);
  assert.match(skirkPage, /accountNumber\(sk\.cr\)/);
  assert.match(skirkPage, /displayNumber\(sk\.hp\)/);
  assert.match(skirkPage, /skirk-hero-set-name/);
  assert.match(skirkPage, /Enka showcase unavailable/);
  assert.doesNotMatch(skirkPage, /sk\.level\s*\|\|\s*90|sk\.talents\s*\|\|\s*'2 \/ 11 \/ 10'|sk\.cr\s*\|\|\s*50\.5|sk\.cd\s*\|\|\s*263\.9/);
  assert.match(core, /const f = enka\.find\(\(c\) => c\.name\.toLowerCase\(\) === n\.toLowerCase\(\)\)/);
  assert.match(core, /window\.__LOXDPSY_TEAM_DPS_SNAPSHOT = dpsSnapshot/);
});

test('playing and listening activity copy gets an accessible dialog marquee with reduced-motion fallback', () => {
  assert.match(popover, /function supportsActivityMarquee\(activity\)/);
  assert.match(popover, /function renderActivityLine\(node, value, fallback/);
  assert.match(popover, /renderActivityLine\(fields\.activityTitle, primary\.title/);
  assert.match(popover, /renderActivityLine\(fields\.subtitle, primary\.subtitle/);
  assert.match(popover, /second\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(refinements, /discord-dialog__activity-marquee\s*\{[\s\S]*?animation-name:discordDialogActivityMarquee/);
  assert.match(refinements, /@keyframes discordDialogActivityMarquee\s*\{[\s\S]*?translateX\(-50%\)/);
  assert.match(refinements, /@media \(prefers-reduced-motion:reduce\)[\s\S]*?discord-dialog__activity-marquee\s*\{[\s\S]*?animation:none !important/);
});

test('compact topbar initializes at restored scroll and Don Toliver footer/legal contrast is improved', () => {
  assert.match(core, /applyChromeState\(y > 56, false\)/);
  assert.match(refinements, /html\[data-page="dontoliver"\]:not\(\[data-theme="dawn"\]\) footer\.footer \.footer__disc/);
  assert.match(refinements, /html\[data-page="dontoliver"\] footer\.footer \.footer__service-pill/);
  assert.match(refinements, /html\[data-page="dontoliver"\] #legal-modal \.legal-modal__body/);
  assert.match(refinements, /html\[data-page="dontoliver"\]\[data-theme="dawn"\] #legal-modal \.legal-modal__body/);
});

test('Etherealmber uses neutral Atlas Commerce surface tokens in both themes', () => {
  assert.match(refinements, /--atlas-page-bg:\s*#121215/);
  assert.match(refinements, /--atlas-surface:\s*#18181b/);
  assert.match(refinements, /html\[data-page="etherealmber"\]\[data-theme="dawn"\]/);
  assert.match(refinements, /--atlas-page-bg:\s*#f4f5f7/);
  assert.match(refinements, /#etherealmber \.eth-hero/);
  assert.match(refinements, /#etherealmber \.eth-prog-item/);
});

test('Genshin profile-book statistics still hydrate from Enka', () => {
  const applyStart = core.indexOf('function applyGenshinProfile(');
  const applyEnd = core.indexOf('// ── Character · Weapon Interactive Viewer', applyStart);
  assert.ok(applyStart >= 0 && applyEnd > applyStart, 'profile hydration is present');
  const apply = core.slice(applyStart, applyEnd);
  for (const id of ['gi-pbook-ach', 'gi-pbook-fr', 'gi-pbook-abyss-floor', 'gi-pbook-abyss-stars', 'gi-pbook-theater', 'gi-pbook-stygian']) {
    assert.ok(apply.includes(`$('${id}')`), `profile hydration updates ${id}`);
    assert.ok(html.includes(`id="${id}"`), `profile markup exposes ${id}`);
  }
  assert.ok(apply.includes('profileStatCount(p.abyssStars)'));
  assert.ok(apply.includes('profileStatCount(p.theaterAct)'));
  assert.ok(apply.includes('profileStatCount(p.stygianIndex)'));
  assert.ok(core.includes('data.friendship ?? data.friendshipCount ?? data.fetterCount'));
  assert.ok(core.includes('stygianIndex: data.stygianIndex'));
  assert.doesNotMatch(core, /PROFILE_STAT_ICONS/, 'profile-book medals no longer depend on remote image candidates');
});

test('Genshin profile statistics use crisp inline SVG badges and a local Cryo emblem', () => {
  const rowStart = html.indexOf('<div class="gi-pbook__rows">');
  const rightPageStart = html.indexOf('<!-- RIGHT PAGE:', rowStart);
  assert.ok(rowStart >= 0 && rightPageStart > rowStart, 'profile-book stat rows are present');
  const rows = html.slice(rowStart, rightPageStart);

  for (const key of ['ach', 'fr', 'abyss', 'theater', 'stygian']) {
    const iconStart = rows.indexOf(`data-gi-stat-ico="${key}"`);
    const iconEnd = rows.indexOf('</span>', iconStart);
    assert.ok(iconStart >= 0 && iconEnd > iconStart, `inline ${key} badge exists`);
    assert.match(rows.slice(iconStart, iconEnd), /<svg\b[^>]*viewBox="0 0 24 24"/);
  }
  assert.doesNotMatch(rows, /gi-pbook__medal-img|static\.wikia\.nocookie\.net|enka\.network\/ui/);
  assert.match(genshinCss, /\.gi-pbook__medal\s*\{[\s\S]*?width:32px !important;[\s\S]*?height:32px !important;/);
  assert.match(genshinCss, /\.gi-pbook__medal > svg\s*\{[\s\S]*?width:18px !important;[\s\S]*?height:18px !important;/);
  assert.match(genshinCss, /\.gi-pbook__row\s*\{[\s\S]*?font-size:13\.2px !important/);

  assert.match(html, /class="gi-pbook__element-badge" role="img" aria-label="Cryo element" title="Cryo"/);
  assert.match(html, /src="assets\/gi\/Cryo\.svg"/);
  const cryoIcon = fs.readFileSync(path.join(root, 'assets', 'gi', 'Cryo.svg'), 'utf8');
  assert.match(cryoIcon, /viewBox="0 0 24 24"/);
  assert.match(cryoIcon, /fill="#9ad8ff"/);
});

test('overview Genshin profile labels use embedded SVGs rather than remote icon images', () => {
  const mainStart = html.indexOf('<dl class="pstats" aria-label="Primary Genshin Impact statistics">');
  const mainEnd = html.indexOf('</dl>', mainStart);
  const subStart = html.indexOf('<dl class="pstats-sub" aria-label="Endgame and companion details">', mainEnd);
  const subEnd = html.indexOf('</dl>', subStart);
  const overview = html.slice(mainStart, mainEnd) + html.slice(subStart, subEnd);

  assert.ok(mainStart >= 0 && mainEnd > mainStart && subStart > mainEnd && subEnd > subStart);
  assert.equal((overview.match(/class="profile-stat-icon"/g) || []).length, 4);
  assert.equal((overview.match(/<svg\b/g) || []).length, 4);
  assert.doesNotMatch(overview, /<img\b|static\.wikia\.nocookie\.net/);
  assert.match(baseCss, /\.profile-stat-icon\s*\{[^}]*fill:currentColor/);
  assert.match(baseCss, /html\[data-theme="dawn"\] \.profile-stat-icon\s*\{/);
});

test('profile-book fixed-height lock starts after the responsive auto-height breakpoint', () => {
  const responsiveStart = genshinCss.indexOf('@media (max-width:960px)');
  const responsiveEnd = genshinCss.indexOf('@media (max-width:640px)', responsiveStart);
  const responsive = genshinCss.slice(responsiveStart, responsiveEnd);
  const lockedStart = genshinCss.indexOf('/* 1. RIGIDLY LOCKED EQUAL-LEVEL 4x4 PROFILE BOOK');
  const locked = genshinCss.slice(lockedStart, genshinCss.indexOf('  .gi-pbook__left,', lockedStart));

  assert.ok(responsiveStart >= 0 && responsiveEnd > responsiveStart, 'responsive book rule is present');
  assert.match(responsive, /\.gi-pbook__left,\s*\.gi-pbook__right\{ min-height:0 !important; height:auto !important; \}/);
  assert.match(locked, /@media \(min-width: 961px\)/);
});
