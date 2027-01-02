/*
 * How Task String looks: the themes of String Wall, and the designs of the app. Loaded first, so nothing flashes.
 * The colour rules are those of String Wall (Look.cs): text is made stronger until it can be read on what lies under it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.Looks = factory(); root.Looks.start(); }
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  // group, name, colours (ground box soft strong text accent), letters, corner, the rest where it is not the usual
  const ROWS = [
    ['String', 'Thread', 'ECE7DD FFFDF8 DFE6E4 8E2F2A 24211D A5352E', 'Clean', 16, 'tick:Round card:Strung'],
    ['String', 'Night thread', '16120F 221C18 332A24 E9B9A6 F3ECE2 F29A88', 'Clean', 16, 'tick:Round card:Strung'],
    ['String', 'Macrame', 'E6D9C5 FFFAF1 F0E2CB 6B4A2B 33261A 8A4E1F', 'Classic', 20, 'edge:Dashed line:Soft pattern:Weave tick:Round card:Strung thread:Rope'],
    ['String', 'Violin', '2A1510 3A1F18 53301F E8B36A F9EBDD F0B567', 'Classic', 10, 'edge:Double line:Soft tick:Round card:Line thread:Wire'],
    ['String', 'Kite', 'CFE4F2 FFFFFF FFE08A D93A2B 15293A C22F22', 'Clean', 24, 'shape:Leaf tick:Hex thread:Beads'],
    ['String', 'Harp', 'F0EBDC FFFEFA E9DDB8 1F4B4A 1D2B2B 7D5A10', 'Classic', 28, 'shape:Arch edge:Line line:Soft pattern:Strings tick:Round card:Line'],
    ['String', 'Lantern', '1B1A2B 28263E 3C3755 FFC861 F6F0E4 FFC861', 'Clean', 22, 'tick:Round card:Strung thread:Lights'],
    ['String', 'Beadwork', 'DDE8DE FFFEFA F6D9C9 1E5A5A 1E2C2A B03A20', 'Soft', 26, 'edge:Dotted tick:Round card:Strung thread:Beads'],
    ['String', 'Yarn', 'F3DFD3 FFF9F4 F6CDBE A43E36 3D1F1C A93A32', 'Hand', 30, 'edge:Dashed pattern:Weave tick:Heart card:Strung thread:Rope'],
    ['String', 'Quantum', '0B0B1E 15152F 232350 7DF0FF ECEDFF 7DF0FF', 'Narrow', 18, 'edge:Neon pattern:Strings wrap:Brackets tick:Hex card:Line thread:Beads'],
    ['String', 'Marionette', '3A1020 4C182B 6B2540 F5D9A8 FBEBE6 F3C98A', 'Classic', 14, 'shape:Ticket edge:Line line:Soft tick:Star card:Strung thread:Rope'],
    ['Tech', 'Terminal', '0A0E0C 101713 1A2A20 45E08C D5F4DF 4CE38F', 'Console', 0, 'edge:Line line:Soft wrap:Prompt tick:Code card:Code thread:Wire'],
    ['Tech', 'Editor', '191B25 232632 313648 FFB86B E8EAF3 82CBFF', 'Code', 8, 'wrap:Braces tick:Code card:Code thread:Wire'],
    ['Tech', 'Blueprint', '103A66 174674 205688 EAF4FF EAF4FF 9AD7FF', 'Narrow', 0, 'edge:Brackets pattern:Grid card:Line thread:Wire'],
    ['Tech', 'Braces', 'F3F4F7 FFFFFF E8ECF7 2B2F77 1B1E2B 4338CA', 'Code', 10, 'edge:Line line:Soft pattern:Braces wrap:Braces tick:Code card:Code thread:Wire'],
    ['Tech', 'Markup', 'FFF6EC FFFFFF FFE6CF B5400F 2A1E18 B03C0C', 'Code', 6, 'edge:Line line:Soft wrap:Tags card:Side thread:Wire'],
    ['Tech', 'Amber screen', '140E04 1E1608 33260C FFB52E FFE3AE FFB52E', 'Console', 4, 'edge:Neon wrap:Prompt tick:Code card:Code thread:Wire'],
    ['Tech', 'Commit', '0E1218 171D26 222C3A 3FB37A E4EAF1 58C98F', 'Code', 12, 'edge:Line line:Soft wrap:Hash tick:Round card:Strung thread:Beads'],
    ['Tech', 'Syntax', '2A1F3D 352849 483763 FF9ED2 F3ECFF 8BE0FF', 'Code', 10, 'pattern:Braces wrap:Function tick:Code card:Side thread:Wire'],
    ['Tech', 'Mainboard', '0C2A22 113A2F 1B5143 E9C46A E4F3EC E9C46A', 'Console', 2, 'shape:Cut edge:Line pattern:Circuit wrap:Brackets tick:Hex card:Line thread:Wire'],
    ['Tech', 'Comment', 'E9ECE6 FBFCFA D9E2D6 33523B 1E2620 3D6B47', 'Typed', 4, 'edge:Dashed line:Soft wrap:Comment tick:Code card:Plain thread:None'],
    ['Tech', 'Kernel', '08090B 121418 202329 F1F3F5 ECEEF1 7CC7FF', 'Console', 0, 'edge:Brackets wrap:Prompt tick:Code card:Line thread:Wire'],
    ['Tech', 'JSON', '0F1729 18223A 243253 7C9CFF E7ECFA A3B8FF', 'Code', 8, 'edge:Line line:Soft pattern:Braces wrap:Braces tick:Code card:Code thread:Beads'],
    ['Tech', 'Stack trace', '190E11 25161A 3D222A FF7A7A FBEAEC FF9A9A', 'Console', 4, 'edge:Line line:Soft wrap:Brackets tick:Code card:Side thread:Wire'],
    ['Tech', 'Compiler', '071D26 0F2D39 1A4454 5FE3D0 E2F3F6 5FE3D0', 'Code', 6, 'pattern:Grid wrap:Function tick:Code card:Code thread:Wire'],
    ['Tech', 'Database', 'E9EEF4 FFFFFF DBE6F2 0F4C81 16202B 0B5CAD', 'Code', 4, 'edge:Line line:Soft pattern:Grid wrap:Brackets card:Line thread:Wire'],
    ['Tech', 'Neural net', '120D26 1C1639 2C2358 A98CFF EFEAFF BFA8FF', 'Code', 14, 'edge:Neon pattern:Circuit wrap:Tags tick:Hex thread:Beads'],
    ['Freelance', 'Ledger', 'E3E9DF FBFCF7 D0DECB 1D4A36 17261E 1D6240', 'Classic', 4, 'edge:Double line:Soft pattern:Lines card:Plain'],
    ['Freelance', 'Kraft', 'D3BA93 FCF6E9 EFDCB8 2D2A26 2B2319 A03E18', 'Clean', 14, 'shape:Ticket edge:Dashed card:Ticket thread:Rope'],
    ['Freelance', 'Invoice', 'E9EAEE FFFFFF F1F2F5 20242C 20242C 9A3412', 'Typed', 2, 'edge:Line line:Soft wrap:Hash card:Plain thread:None'],
    ['Freelance', 'Studio', 'D8D2C8 F9F6F0 E6C9A8 3C4A3E 262A25 8B4A17', 'Soft', 18, 'tick:Round card:Side'],
    ['Freelance', 'Night shift', '10151C 1A212B 28333F F2D06B ECEFF2 F2D06B', 'Clean', 20, 'tick:Round card:Side thread:Lights'],
    ['Freelance', 'Nomad', 'D9E3DC FDFBF4 F3D9B1 0F4C5C 16282C 0F5D70', 'Narrow', 16, 'shape:Cut edge:Dashed line:Soft tick:Hex card:Ticket thread:Rope'],
    ['Logo design', 'Artboard', 'D7D9DD FFFFFF ECEEF2 1C1E22 1C1E22 0A5FE0', 'Clean', 0, 'edge:Handles pattern:Dots card:Line thread:None'],
    ['Logo design', 'Construct', 'F4F2EC FFFFFF E9EEF1 E8502B 20262B C23A17', 'Narrow', 0, 'edge:Line line:Soft pattern:Grid card:Line thread:Wire'],
    ['Logo design', 'Vector', 'EFEBFA FFFFFF DED5FA 5B21B6 1F1533 6D28D9', 'Clean', 14, 'edge:Handles pattern:Plus tick:Hex card:Side thread:Beads'],
    ['Logo design', 'Monogram', '1C1C1C 272624 3A3733 D8B878 F4EFE6 DDBD7E', 'Classic', 0, 'edge:Double tick:Hex card:Line'],
    ['Logo design', 'Negative space', '111111 FFFFFF E9E9E9 111111 111111 111111', 'Clean', 0, 'tick:Round card:Side thread:None'],
    ['Logo design', 'Sketchbook', 'EDE6D6 FFFDF6 E3E0D3 3B4C68 2A2D33 9B3D2B', 'Hand', 12, 'edge:Line line:Text pattern:Dots card:Line'],
    ['Brand design', 'Poster', 'D9341C FFFFFF F6E4DD 121212 121212 C22B14', 'Narrow', 0, 'card:Side thread:None'],
    ['Brand design', 'Cobalt', '2440D8 FFFFFF DFE4FF FFD53D 12172E 2440D8', 'Clean', 32, 'tick:Round'],
    ['Brand design', 'Swiss', 'F2F2F0 FFFFFF E30613 111111 111111 C8050F', 'Clean', 0, 'edge:Line line:Text card:Plain thread:None'],
    ['Brand design', 'Campaign', 'FF7A45 FFF8F1 FFD9C2 2B124C 2B124C 6B2BB5', 'Narrow', 26, 'shape:Leaf tick:Star card:Ticket thread:Beads'],
    ['Brand design', 'Botanica', '24392B F7F4E8 DCE3C6 C9D66B 1E2A20 3E6B2F', 'Classic', 24, 'shape:Arch tick:Flower card:Side thread:Rope'],
    ['Brand design', 'Swing tag', 'C9C2F0 FFFFFF E9E5FF 1B1464 1B1464 5A35C8', 'Clean', 18, 'shape:Cut edge:Line line:Text tick:Round card:Ticket'],
    ['Robot design', 'Servo', 'D6DADD F6F8F9 E3E8EB F26B1D 1F262B B5450A', 'Narrow', 10, 'shape:Cut edge:Brackets pattern:Plus tick:Hex card:Side thread:Wire'],
    ['Robot design', 'Cyborg', '0C1116 141C23 1F2C36 29E0D0 E2F3F4 29E0D0', 'Narrow', 16, 'shape:Cut edge:Neon pattern:Circuit wrap:Brackets tick:Hex card:Line thread:Wire'],
    ['Robot design', 'Rover', 'C7683F FFF4E8 F3CFAE 3A2418 2F1D14 9A3B12', 'Narrow', 14, 'tick:Hex card:Side thread:Wire'],
    ['Robot design', 'Mecha', '1D2240 28305A 3A4580 F24F4F F0F2FF FFD34E', 'Narrow', 12, 'shape:Cut edge:Thick tick:Hex card:Side thread:Wire'],
    ['Robot design', 'Chrome', 'BFC7CF EEF2F5 D5DDE4 2A3540 1B242C 1D5F8A', 'Narrow', 30, 'edge:Double line:Soft tick:Round thread:Beads'],
    ['Robot design', 'Sensor', '1A0F2E 25173F 38245C B6FF4D F0E9FF B6FF4D', 'Console', 8, 'edge:Brackets pattern:Grid wrap:Brackets tick:Hex card:Code thread:Wire'],
    ['Sweet', 'Ribbon', 'FBE1E8 FFFAFB F9CCD8 A92C59 4A1528 B02A5B', 'Classic', 12, 'shape:Scallop edge:Dashed pattern:Checks tick:Heart'],
    ['Sweet', 'Daisy', 'E3DDF6 FFFDF7 FFE9A8 6B4FA8 2D2147 6E46B4', 'Soft', 32, 'edge:Dotted pattern:Dots tick:Flower thread:Beads'],
    ['Sweet', 'Sherbet', 'FFDCC8 FFF9F3 C9ECDD C2415E 43202B B83556', 'Written', 28, 'edge:Thick line:Soft tick:Heart thread:Beads'],
    ['Sweet', 'Peony', 'F6C9D4 FFF7F8 FBDDE4 8C1C44 3F1022 A11E50', 'Classic', 30, 'shape:Leaf wrap:Hearts tick:Heart card:Strung'],
    ['Sweet', 'Ballet', 'F7E9E6 FFFDFC F3D3CF 8A4B52 43282C 96434F', 'Script', 26, 'shape:Arch edge:Line line:Soft tick:Round card:Line'],
    ['Sweet', 'Cherry', 'FFF1E6 FFFFFF FFD6D6 C1121F 3C1015 B80F1C', 'Soft', 24, 'edge:Dashed pattern:Hearts tick:Heart thread:Beads'],
    ['Sweet', 'Unicorn', 'DCD0FA FFFBFF CFF1EE 7A3FC2 2E1B4D 7A3AC0', 'Hand', 32, 'pattern:Stars wrap:Stars tick:Star thread:Lights'],
    ['Sweet', 'Pearl', 'ECE9E4 FFFFFF F6EEEA B98A8F 3A2F33 8E4C57', 'Classic', 22, 'shape:Scallop tick:Round card:Strung thread:Beads'],
    ['Sweet', 'Mermaid', 'BFE6E4 F7FFFE D9D2F5 0F5E68 113338 0E6470', 'Soft', 28, 'shape:Scallop tick:Star thread:Beads'],
    ['Sweet', 'Moonlight', '2B2145 382C58 4F3F78 F7C6E0 F7F0FF F7C6E0', 'Script', 28, 'edge:Dotted pattern:Stars wrap:Stars tick:Star card:Strung thread:Lights'],
    ['Only colours', 'Blush', 'F9D5DA FFF5EC F2B8C3 7A1238 42101F A31F4C', '', 16, ''],
    ['Only colours', 'Lilac', 'DDD4EE F8F5FD C9BAE6 4B3380 241A3D 6A3FB0', '', 16, ''],
    ['Only colours', 'Butter', 'F5E6B8 FFFAEB F2D27A 5A3A12 33230D 93500B', '', 16, ''],
    ['Only colours', 'Mint', 'CFE6DA F4FBF7 A9D3BF 17513F 10302A 11694D', '', 16, ''],
    ['Only colours', 'Sky', 'CDDFEA F1F7FB A9CBE0 173F6B 122637 1A48C4', '', 16, ''],
    ['Only colours', 'Paper', 'F2EFE8 FCFAF6 E2DCCD B53A16 1E2321 AF3B16', '', 16, ''],
    ['Only colours', 'Ink', '14181B 20262A 30393F F2B441 EFECE4 F2B441', '', 16, ''],
    ['Only colours', 'Plum', '23131F 341E2F 4D2D45 F2B8CF F8EAF1 F4A6C4', '', 16, ''],
    ['Only colours', 'Night', '171528 24213C 38335C C9B8F5 EFECFA 9FE0C4', '', 16, ''],
    ['Only colours', 'Pine', '17352D 1F443A 2F5C4F F3C969 F1EEE1 F3C969', '', 16, ''],
    ['Only colours', 'Cocoa', '2B1D17 3B2A22 563E32 F0C9A6 F7ECE3 F2AE7C', '', 16, ''],
    ['Before', 'Blue day', 'F5F6FA FFFFFF E9EDFF 2F4BCB 151821 2F4BCB', 'System', 16, 'tick:Round'],
    ['Before', 'Blue night', '0F1115 181B22 1E2547 8EA2FF E9EBF1 8EA2FF', 'System', 16, 'tick:Round'],
  ];
  const USUAL = { shape: 'Round', edge: 'None', line: 'Accent', pattern: 'None', wrap: 'None', tick: 'Square', card: 'Filled', thread: 'String' };
  const THEMES = ROWS.map(([group, name, colors, letters, corner, rest]) => ({
    group, name, colors: colors.split(' '),
    kit: Object.assign({ letters: letters || 'Clean', corner }, USUAL, Object.fromEntries((rest ? rest.split(' ') : []).map((x) => x.split(':')))),
  }));
  const GROUPS = [['String', 'String'], ['Tech', 'Tech'], ['Freelance', 'Freelance'], ['Logo design', 'Logo'], ['Brand design', 'Brand'],
    ['Robot design', 'Robots'], ['Sweet', 'Sweet'], ['Only colours', 'Plain'], ['Before', 'Earlier']];
  const DESIGNS = [['one', 'One string', 'Your day and its free time'], ['string', 'String', 'Cards on a thread'], ['boxes', 'Boxes', 'Like your wall'], ['day', 'Day', 'Hour by hour'],
    ['list', 'List', 'Only the words'], ['classic', 'Earlier', 'As it was before']];
  const OPTIONS = {
    tick: ['Square', 'Round', 'Hex', 'Heart', 'Star', 'Flower', 'Code'],
    card: [['Filled', 'Filled'], ['Line', 'Outline'], ['Side', 'Side line'], ['Ticket', 'Ticket'], ['Strung', 'On a string'], ['Code', 'Code line'], ['Plain', 'No card']],
    thread: [['String', 'String'], ['Rope', 'Rope'], ['Wire', 'Wire'], ['Beads', 'Beads'], ['Lights', 'Lights'], ['None', 'None']],
    letters: ['Clean', 'System', 'Classic', 'Narrow', 'Soft', 'Written', 'Hand', 'Script', 'Code', 'Console', 'Typed'],
  };
  // Names that Windows and Android know: for large words, and for the rest.
  const SYS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const FONTS = {
    Clean: ['Lexend, ' + SYS, SYS], System: [SYS, SYS],
    Classic: ['"Sitka Display", "Noto Serif", Georgia, serif', '"Sitka Text", "Noto Serif", Georgia, serif'],
    Narrow: ['"Bahnschrift SemiCondensed", Bahnschrift, sans-serif-condensed, "Roboto Condensed", ' + SYS, 'Bahnschrift, sans-serif-condensed, "Roboto Condensed", ' + SYS],
    Soft: ['Candara, Lexend, ' + SYS, 'Candara, Lexend, ' + SYS],
    Written: ['"Segoe Print", casual, cursive', '"Segoe Print", casual, cursive'], Hand: ['"Ink Free", casual, cursive', '"Ink Free", casual, cursive'],
    Script: ['"Segoe Script", "Dancing Script", cursive', 'Candara, Lexend, ' + SYS],
    Code: ['"Cascadia Mono", "Droid Sans Mono", monospace', '"Cascadia Mono", "Droid Sans Mono", monospace'],
    Console: ['Consolas, "Droid Sans Mono", monospace', 'Consolas, "Droid Sans Mono", monospace'],
    Typed: ['"Courier New", serif-monospace, monospace', '"Courier New", serif-monospace, monospace'],
  };
  const WRAPS = { Braces: ['{ ', ' }'], Tags: ['<', ' />'], Function: ['', '()'], Prompt: ['> ', '_'], Comment: ['// ', ''], Hash: ['# ', ''], Brackets: ['[ ', ' ]'],
    Hearts: ['\u2665 ', ' \u2665'], Stars: ['\u2726 ', ' \u2726'], Dashes: ['\u2014 ', ' \u2014'] };

  // ---------------------------------------------------------------- colour sums ([r, g, b])
  const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.replace('#', '').slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const mix = (a, b, much) => a.map((v, i) => Math.round(v * much + b[i] * (1 - much)));
  const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const least = (c, on) => Math.min(...on.map((g) => contrast(c, g)));
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
  function read(c, towards, need, on) {
    for (let t = 0; t <= 1.001; t += 0.05) { const x = mix(towards, c, Math.min(1, t)); if (least(x, on) >= need) return x; }
    return towards;
  }
  function hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }

  /** The colours to draw with on one ground. */
  function tone(ground, wish, glow, strong) {
    const far = contrast(WHITE, ground) > contrast(BLACK, ground) ? WHITE : BLACK;
    let text = strong ? mix(far, ground, far === WHITE ? 0.94 : 0.82) : contrast(wish, ground) >= 4.5 ? wish : mix(far, ground, 0.94);
    text = read(text, far, strong ? 4.5 : 7, [ground]);
    let much = 0.07;
    while (much > 0 && contrast(text, mix(text, ground, much)) < 4.55) much = Math.max(0, much - 0.01);
    const inner = mix(text, ground, much);
    const on = [ground, inner];
    const quiet = read(mix(text, ground, 0.72), text, 4.5, on);
    const accent = read(strong ? text : glow, text, 4.5, on);
    const ink = [ground, WHITE, BLACK].sort((a, b) => Math.min(4.5, contrast(b, accent)) - Math.min(4.5, contrast(a, accent)))[0];
    const night = far === WHITE;
    const faint = (c) => { let m = night ? 0.18 : 0.11; while (m > 0 && contrast(text, mix(c, ground, m)) < 4.55) m = Math.max(0, m - 0.01); return mix(c, ground, m); };
    const word = (day, dark) => { // a colour with a meaning, as text and as the faint ground under it
      const c = rgb(night ? dark : day), soft = faint(c);
      return [read(c, text, 4.5, on.concat([soft])), soft];
    };
    const aSoft = faint(accent), a2 = read(accent, text, 4.5, [aSoft]);
    const [bad, badSoft] = word('C9302C', 'FF7A73'), [good, goodSoft] = word('0B7A54', '4FD1A1'), [high, highSoft] = word('A82070', 'F38BC6'), [warn] = word('8A5200', 'F2B04B');
    return { base: ground, text, muted: quiet, line: mix(text, ground, 0.14), edge: read(mix(text, ground, 0.45), text, 3, [ground]), inner, accent, 'accent-ink': ink, 'accent-soft': aSoft, 'accent-on-soft': a2,
      overdue: bad, 'overdue-soft': badSoft, doing: good, 'doing-soft': goodSoft, high, 'high-soft': highSoft, warn };
  }
  /** Everything a theme needs on the page: four grounds, each with colours that can be read on it. */
  function colours(c) {
    const [ground, box, soft, strong, text, accent] = c.map(rgb);
    return { page: tone(ground, text, accent), card: tone(box, text, accent), soft: tone(soft, text, accent), strong: tone(strong, text, accent, true),
      night: contrast(WHITE, ground) > contrast(BLACK, ground) };
  }
  /** A theme from two hues, light or dark (as in String Wall). */
  function own(o) {
    const h = +o.hue || 0, a = +o.accent || 0;
    const c = o.dark ? [hsl(h, 0.28, 0.10), hsl(h, 0.24, 0.16), hsl(h, 0.26, 0.25), hsl(a, 0.70, 0.80), hsl(h, 0.30, 0.95), hsl(a, 0.75, 0.76)]
      : [hsl(h, 0.50, 0.89), hsl(h, 0.55, 0.975), hsl(h, 0.55, 0.82), hsl(a, 0.52, 0.30), hsl(h, 0.40, 0.13), hsl(a, 0.65, 0.38)];
    return { group: '', name: 'My colours', colors: c.map((x) => hex(x).slice(1)), kit: Object.assign({ letters: 'Clean', corner: 16 }, USUAL, { tick: 'Round', card: 'Strung' }) };
  }

  // ---------------------------------------------------------------- what is chosen
  const KEY = 'tb.look', WALL = 'tb.walllook';
  const FIRST = { mode: 'wall', design: 'one', light: 'Thread', dark: 'Night thread', one: 'Thread', own: { hue: 30, accent: 5, dark: false }, kit: {}, size: 100, close: false };
  let chosen = null, wall = null;
  const named = (n) => THEMES.find((t) => t.name === n);
  const word = (v) => (typeof v === 'string' && /^[A-Za-z]{1,20}$/.test(v) ? v : null);
  /** A look that came over the network: only what we know how to draw. */
  function clean(l) {
    if (!l || typeof l !== 'object' || !Array.isArray(l.colors) || l.colors.length !== 6 || !l.colors.every((c) => /^#?[0-9a-f]{6}$/i.test(c))) return null;
    const k = l.kit || {}, kit = Object.assign({ letters: 'Clean', corner: 16 }, USUAL);
    Object.keys(USUAL).concat('letters').forEach((n) => { if (word(k[n])) kit[n] = k[n]; });
    if (!FONTS[kit.letters]) kit.letters = 'Clean';
    if (Number.isFinite(k.corner)) kit.corner = Math.max(0, Math.min(40, k.corner));
    return { group: '', name: String(l.name || 'Your wall').slice(0, 40), colors: l.colors.map((c) => c.replace('#', '')), kit };
  }
  const isNight = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  function current() {
    const c = chosen || FIRST;
    if (c.mode === 'wall' && wall) return wall;
    if (c.mode === 'one') return named(c.one) || THEMES[0];
    if (c.mode === 'own') return own(c.own);
    return named(isNight() ? c.dark : c.light) || named(isNight() ? 'Night thread' : 'Thread');
  }
  const kitOf = (t) => Object.assign({}, t.kit, (chosen || FIRST).kit);
  const radius = (corner) => Math.round(Math.max(0, corner) * 0.8);

  /** Puts a theme on an element: the whole page, or a small sample. */
  function wear(el, t, kit) {
    const c = colours(t.colors), set = (n, v) => el.style.setProperty(n, v);
    ['page', 'card', 'soft', 'strong'].forEach((g) => Object.keys(c[g]).forEach((n) => set('--' + g + '-' + n, hex(c[g][n]))));
    const f = FONTS[kit.letters] || FONTS.Clean, w = WRAPS[kit.wrap] || ['', ''];
    set('--display', f[0]); set('--body', f[1]);
    set('--r', radius(kit.corner) + 'px');
    set('--wrap-a', JSON.stringify(w[0])); set('--wrap-b', JSON.stringify(w[1]));
    ['tick', 'card', 'thread', 'edge', 'shape', 'pattern'].forEach((n) => { el.dataset[n] = kit[n]; });
    el.dataset.line = kit.line;
    return c;
  }
  let telling = 0;
  function apply() {
    if (typeof document === 'undefined') return;
    const el = document.documentElement, c0 = chosen || FIRST, t = current(), kit = kitOf(t);
    if (c0.design === 'list' && !c0.kit.card) kit.card = 'Plain';
    if (c0.design === 'classic' && !c0.kit.card) kit.card = 'Filled';
    const c = wear(el, t, kit);
    el.dataset.design = c0.design; el.dataset.night = String(c.night); el.dataset.close = String(!!c0.close);
    el.style.setProperty('color-scheme', c.night ? 'dark' : 'light');
    el.style.setProperty('--size', String((+c0.size || 100) / 100));
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = hex(c.page.base); m.removeAttribute('media'); });
    const app = window.TaskBridgeAndroid;
    if (app && app.setLook) {
      const tell = () => { try { app.setLook(say); } catch (e) { /* older app */ } };
      const say = JSON.stringify({ ground: hex(c.page.base), night: c.night, box: hex(c.card.base), text: hex(c.card.text), muted: hex(c.card.muted), accent: hex(c.card.accent), ink: hex(c.card['accent-ink']) });
      clearTimeout(telling);
      telling = setTimeout(tell, telling ? 250 : 0); // not at every step of a slider
    }
    if (api.onchange) api.onchange();
  }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(chosen)); } catch (e) { /* no storage: until it is closed */ } }
  function load() {
    const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const c = get(KEY) || {};
    chosen = Object.assign({}, FIRST, c, { own: Object.assign({}, FIRST.own, c.own), kit: Object.assign({}, c.kit) });
    // One string came in 1.10. Who wore the usual design before sees it once; the choice after that stays.
    if (!c.one2) { chosen.one2 = true; if (chosen.design === 'string') chosen.design = 'one'; if (c.design) keep(); }
    if (!DESIGNS.some((d) => d[0] === chosen.design)) chosen.design = FIRST.design;
    wall = clean(get(WALL));
  }
  const api = {
    THEMES, GROUPS, DESIGNS, OPTIONS, FONTS, colours, contrast, rgb, hex, own, clean, wear, current, kitOf, radius, onchange: null,
    get chosen() { return chosen || FIRST; },
    get wall() { return wall; },
    set(patch) { Object.assign(chosen, patch); keep(); apply(); },
    setKit(name, value) { if (value == null) delete chosen.kit[name]; else chosen.kit[name] = value; keep(); apply(); },
    /** The wall changed its look. True when that changes what is shown here. */
    setWall(l) {
      const was = JSON.stringify(wall), next = clean(l);
      if (!next || JSON.stringify(next) === was) return false;
      wall = next;
      try { localStorage.setItem(WALL, JSON.stringify(next)); } catch (e) { /* asked again next time */ }
      apply();
      return true;
    },
    start() {
      load(); apply();
      try { localStorage.removeItem('tb.wall'); } catch (e) { /* no storage */ }
      const m = matchMedia('(prefers-color-scheme: dark)');
      if (m.addEventListener) m.addEventListener('change', apply); else if (m.addListener) m.addListener(apply);
      window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === WALL) { load(); apply(); } });
    },
  };
  return api;
});
