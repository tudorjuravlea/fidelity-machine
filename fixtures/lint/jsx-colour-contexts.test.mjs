// adherence-lint raw-hex in script and JSX: a hash sign with hex digits is quiet in two places only.
//   node --test "fixtures/lint/*.test.mjs"
// The two errors of a lint are not equal: a false alarm costs one look, a colour that goes silent
// ships. So a hex in a .js, .jsx, .ts or .tsx file is a finding wherever it stands, except where
// its place in the syntax says it is copy and cannot be a style value: the value of a text
// attribute (or key, or data-testid) written on a tag, and the text that directly follows an
// element's opening tag or directly precedes its closing tag. Nothing is excused by how a name or
// a word looks: a variable named `title`, a capitalised word before the hex, a "/" before it and
// a string the lint cannot class all fire. Each case runs the real CLI with --json on a throwaway
// source tree, against the neutral em-dash fixture lock, and reads only the raw-hex section. The
// harness is repeated here, not imported: a test file that imports another runs that file's
// cases a second time.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', '..', 'scripts', 'adherence-lint.mjs');
const BASE_LOCK = readFileSync(path.join(HERE, 'em-dash', 'design-lock.json'), 'utf8');

function rawHexOf(dir) {
  const r = spawnSync(process.execPath, [CLI, '--lock', path.join(dir, 'design-lock.json'), '--json'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.notEqual(r.status, 2, `lint setup error: ${r.stderr}`);
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l))
    .filter((x) => x.type === 'finding' && x.section === 'raw-hex');
}
// One source file, named a.tsx unless said. Returns the raw-hex findings as "line LEVEL value".
function lint(source, name = 'a.tsx') {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-jsx-'));
  try {
    writeFileSync(path.join(dir, 'design-lock.json'), BASE_LOCK);
    writeFileSync(path.join(dir, name), source);
    return rawHexOf(dir).map((x) => `${x.line} ${x.level} ${x.detail.match(/#[0-9a-fA-F]+/)?.[0]}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const quiet = (source, name) => assert.deepEqual(lint(source, name), [], source);
const fires = (source, expected, name) => assert.deepEqual(lint(source, name), expected, source);

// ---------------------------------------------------------------- position one: a text attribute on a tag
test('the value of a text attribute on a tag is copy, whatever it holds', () => {
  quiet('export const A = () => <a aria-label="Issue #feed12" title="see #bad123">x</a>;\n');
  quiet('export const A = () => <img alt="build #abcdef" src="x.png" />;\n');
  quiet('export const A = () => <input placeholder="ref #123456" aria-description={"ref #cafe42"} />;\n');
  quiet("export const A = () => <a aria-label={'issue #feed12'} title={`ref #bad123`}>x</a>;\n");
  quiet('export const A = () => (\n  <a\n    aria-label="Issue #feed12"\n    title="see #bad123"\n    onClick={() => go({ to: 1 })}\n  >\n    x\n  </a>\n);\n');
});

test('a key and a test id on a tag are names; an id and a link to a fragment were never read', () => {
  quiet('export const A = () => <li key="row-#fed123" data-testid="row-#abc999">x</li>;\n');
  quiet('export const A = () => <a id="abc123" href="#abc123">x</a>;\n');
});

test('a text attribute and a colour on one tag: only the colour fires', () => {
  fires('export const A = () => <Icon title="see #bad123" color="#ff0011" aria-label="ref #cafe42" />;\n', ['1 ERROR #ff0011']);
  fires('export const A = () => <button aria-label="pink #d81b60" style={{ background: "#d81b61" }} />;\n', ['1 ERROR #d81b61']);
});

// ---------------------------------------------------------------- position two: text beside an element's own tags
test('text that follows an opening tag or precedes a closing tag is copy', () => {
  quiet('export const A = () => <p>Ticket #1234</p>;\n');
  quiet('export const A = () => (\n  <p className="note">\n    see #cafe42 for details, or #fff\n  </p>\n);\n');
  quiet('export const A = () => <li className="row"><span>order #123456</span><b className="x">y</b></li>;\n');
  quiet('export const A = () => <li className="row">ticket #1234 <b className="x">y</b></li>;\n');
  quiet('export const A = () => <p>{t("order")} no. #123456</p>;\n');
  quiet('export const A = () => <p>Bug [#feed12] was fixed</p>;\n');
});

test('a backtick or an apostrophe earlier in the file changes nothing: text is read by its own tags', () => {
  quiet('const re = /`/;\nexport const A = () => (\n  <p>\n    see #1234\n  </p>\n);\n');
  quiet("const s = \"it's\";\nexport const A = () => <p>Ticket #1234</p>;\n");
});

test('a .jsx file is read by the same rules', () => {
  fires('export const A = () => <a aria-label="issue #feed12" className="bg-[#aabbcc]">Ticket #1234</a>;\n', ['1 ERROR #aabbcc'], 'a.jsx');
});

// ---------------------------------------------------------------- the real fixture, read as a tree
test('the negative fixture holds nine hex-looking strings and exactly one is a finding', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-jsx-fixture-'));
  try {
    cpSync(path.join(HERE, 'raw-hex-tsx'), dir, { recursive: true });
    const source = readFileSync(path.join(dir, 'Ticket.tsx'), 'utf8');
    assert.equal((source.replace(/^\/\/.*$/gm, '').match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length, 9, 'the fixture changed: count its hex-looking strings again');
    const r = rawHexOf(dir);
    assert.equal(r.length, 1, JSON.stringify(r));
    assert.equal(`${r[0].file}:${r[0].line} ${r[0].level}`, 'Ticket.tsx:10 ERROR');
    assert.match(r[0].detail, /raw hex #0e5a36 \(1x\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- a name excuses nothing
test('an identifier named like a text attribute is a value like any other: variable, default, field, member', () => {
  fires('const title = "#222b45";\n', ['1 ERROR #222b45']);
  fires('let title = "#222b45", accent = "#d81b60";\n', ['1 ERROR #222b45', '1 ERROR #d81b60']);
  fires('let title="#222b45";\n', ['1 ERROR #222b45']);
  fires("var alt = \"#f7f9fc\"; var key = '#00ff01';\n", ['1 ERROR #f7f9fc', '1 ERROR #00ff01'], 'a.js');
  fires('const placeholder = `1px dashed #8f9bb3`;\n', ['1 ERROR #8f9bb3']);
  fires("export function Field({ placeholder = \"#8f9bb3\", title = '#222b45' }) { return null; }\n", ['1 ERROR #8f9bb3', '1 ERROR #222b45']);
  fires('export default function Legend({ items, title = "#222b45" }: Props) { return null; }\n', ['1 ERROR #222b45']);
  fires('class Theme { title = "#222b45"; placeholder = "#8f9bb3"; }\n', ['1 ERROR #222b45', '1 ERROR #8f9bb3'], 'a.ts');
  fires('enum Palette { title = "#222b45", alt = "#f7f9fc" }\n', ['1 ERROR #222b45', '1 ERROR #f7f9fc'], 'a.ts');
  fires('props.title = "#222b45";\nelement.setAttribute("title", "#7b1fa2");\n', ['1 ERROR #222b45', '2 ERROR #7b1fa2'], 'a.js');
});

test('a theme object fires on every key, also on keys named like a text attribute', () => {
  const source = 'export const theme = {\n  text: "#111111",\n  placeholder: "#999999",\n  title: "#222222",\n  label: \'#666666\',\n  "aria-label": "#333333",\n};\n';
  fires(source, ['2 ERROR #111111', '3 ERROR #999999', '4 ERROR #222222', '5 ERROR #666666', '6 ERROR #333333'], 'theme.js');
});

test('a text attribute is excused only as a whole literal written with no space around "="', () => {
  fires('export const A = () => <a title={t("ref #abc123")}>x</a>;\n', ['1 ERROR #abc123']);
  fires('export const A = () => <a aria-label={`Issue #${n} (#feed12)`}>x</a>;\n', ['1 ERROR #feed12']);
  fires('export const A = () => <Tip title={<b style={{ color: "#d81b60" }}>x</b>}>y</Tip>;\n', ['1 ERROR #d81b60']);
  fires('export const A = () => <a title = "ink #222b45">x</a>;\n', ['1 ERROR #222b45']);
  fires('export const A = () => <a title="a\n  #222b45">x</a>;\n', ['2 ERROR #222b45']);
});

test('copy in a prop the lint does not know, and a string it cannot class, stay findings', () => {
  fires('export const A = () => <Badge label="see #cafe42" />;\n', ['1 ERROR #cafe42']);
  fires('export const A = () => <Swatch name="Primary" value="#d81b60" label="Primary #d81b61" />;\n', ['1 ERROR #d81b60', '1 ERROR #d81b61']);
  fires('export const msg = "Order #123456 shipped";\ntoast(`Build #abcdef passed`);\n', ['1 ERROR #123456', '2 ERROR #abcdef']);
  fires('export const A = ({ open }) => <span>{open ? "Order #123456" : "Build #abcdef"}</span>;\n', ['1 ERROR #123456', '1 ERROR #abcdef']);
  fires('export const A = () => <p>{"Order"} #123456 {"x"}</p>;\n', ['1 ERROR #123456']);
});

// ---------------------------------------------------------------- a word excuses nothing
test('a capitalised word before a hex is a css value like any other', () => {
  fires('export const A = () => <div style={{ borderColor: "Transparent #d81b60", outline: "2px Solid #7b1fa2" }} />;\n', ['1 ERROR #d81b60', '1 ERROR #7b1fa2']);
  fires('const s = { border: "1px Solid #d81b60", scrollbarColor: "Canvas #7b1fa2" };\n', ['1 ERROR #d81b60', '1 ERROR #7b1fa2']);
  fires('const s = "BORDER: 1PX SOLID #D81B60";\n', ['1 ERROR #D81B60']);
  fires('const s = `\n  outline: 2px solid Highlight;\n  scrollbar-color: ButtonFace #d81b60;\n`;\n', ['3 ERROR #d81b60']);
  fires('el.style.border = "1px SOLID #d81b60";\n$(el).css("border", "1px Solid #7b1fa2");\n', ['1 ERROR #d81b60', '2 ERROR #7b1fa2'], 'a.js');
  fires('const b = cond ? "Dotted #d81b60" : "none";\n', ['1 ERROR #d81b60']);
  fires('const s = { scrollbarColor: "currentColor #ff0011" };\n', ['1 ERROR #ff0011']);
});

test('a colour named in copy fires where the copy is a string and not text on a tag', () => {
  fires('const label = "Primary #d81b60";\n', ['1 ERROR #d81b60']);
  fires('const s = "COLOR #d81b60";\n', ['1 ERROR #d81b60']);
  fires('export const A = () => <Text color="Brand #d81b60" />;\n', ['1 ERROR #d81b60']);
  fires('export const A = () => <Swatch>{"Primary #d81b60"}</Swatch>;\n', ['1 ERROR #d81b60']);
});

// ---------------------------------------------------------------- one stray character derails nothing
test('a backtick in a regular expression above a styled template hides nothing below it', () => {
  fires('const parts = text.split(/`/);\nconst Box = styled.div`\n  color: #d81b60;\n`;\n', ['3 ERROR #d81b60']);
  fires("const x = text.replace(/`/, '');\nconst Box = styled.div`\n  color: #d81b60;\n`;\n", ['3 ERROR #d81b60']);
  fires('const re = /["\'`]/g;\nconst Box = styled.div`\n  color: #d81b60;\n`;\n', ['3 ERROR #d81b60']);
  fires('const text = md.split(/`/);\nexport const A = () => <div className={`p-2`} style={{ color: "#d81b60" }} />;\nconst B = styled.div`\n  background: #7b1fa2;\n`;\n', ['2 ERROR #d81b60', '4 ERROR #7b1fa2']);
});

test('a line comment written inside a template above a styled template hides nothing below it', () => {
  fires('const Title = styled.h1`font-size: 2rem; // big`;\nconst Box = styled.div`\n  color: #d81b60;\n`;\n', ['3 ERROR #d81b60']);
  fires('const banner = `${a} // ${b}`;\nconst Box = styled.div`\n  color: #d81b60;\n`;\n', ['3 ERROR #d81b60']);
});

test('a backtick or an apostrophe in text hides nothing below it', () => {
  fires('export const A = () => <code>`</code>;\nconst B = styled.div`\n  background: #7b1fa2;\n`;\n', ['3 ERROR #7b1fa2']);
  fires("export const A = () => <><p>Don't</p><style>{`.a::before { content: 'x';\n  color: #d81b60;\n}`}</style></>;\n", ['2 ERROR #d81b60']);
  fires("export const A = () => <p>Don't</p>;\nconst Box = styled.div`\n  color: #ff0077;\n`;\nconst x = 'y';\n", ['3 ERROR #ff0077']);
  fires("export const A = () => <p>Don't</p>;\nexport const B = () => <p>the 90's <Icon color='#ff0011' /> it's</p>;\n", ['2 ERROR #ff0011']);
});

test('a stray backtick on line 1 and the colour on line 500: still a finding', () => {
  const filler = Array.from({ length: 497 }, (_, i) => `const n${i} = ${i};`).join('\n');
  fires(`const parts = text.split(/\`/);\n${filler}\nconst Box = styled.div\`\n  color: #d81b60;\n\`;\n`, ['500 ERROR #d81b60']);
  fires(`export const A = () => <p>Don't</p>; // it's\n${filler}\nconst s = {\n  color: '#d81b60',\n};\n`, ['500 ERROR #d81b60']);
});

test('a quoted attribute that spans lines is read on every line', () => {
  fires('export const A = () => (\n  <animate\n    values="\n      #d81b60;\n      #7b1fa2"\n  />\n);\n', ['4 ERROR #d81b60', '5 ERROR #7b1fa2']);
  fires('export const A = () => (\n  <p className="\n    p-2 bg-[#aabbcc]\n  ">x</p>\n);\nexport const B = () => <p className="c-#333444 bg-#f5f5f6">y</p>;\n',
    ['3 ERROR #aabbcc', '6 ERROR #333444', '6 ERROR #f5f5f6']);
});

// ---------------------------------------------------------------- tags written in strings
// Plain script builds markup from strings: "<li>" on one line, "</li>" three lines down. The two
// pair as an element, and what stands between them is code. A span is text only if it holds no
// quote, no backtick, no ";", no "=" and no "(".
test('code between two tags that are written in strings is not text', () => {
  fires("var s = '<div>' + '\\n';\nvar palette = ['#d81b60', '#7b1fa2'];\nel.style.background = \"#00897b\";\ns += '</div>';\n", ['2 ERROR #d81b60', '2 ERROR #7b1fa2', '3 ERROR #00897b'], 'build.js');
  fires('out.push("<li>");\nel.style.background = "#d81b60";\nout.push("</li>");\n', ['2 ERROR #d81b60'], 'a.js');
  fires('const open = "<span>"; const c = "#d81b60"; const close = "</span>";\n', ['1 ERROR #d81b60'], 'a.js');
  fires("let html = \"<td>\";\nconst tint = '#d81b60';\nhtml += cell + \"</td>\";\n", ['2 ERROR #d81b60'], 'a.js');
  fires('const tpl = "<p>"\nconst color = "#d81b60"\nconst end = "</p>"\n', ['2 ERROR #d81b60'], 'a.js');
  fires('const s = `<div>`; const tint = `#d81b60`; const e = `</div>`;\n', ['1 ERROR #d81b60']);
  fires('document.write("<body>"); document.body.style.color = "#d81b60"; document.write("</body>");\n', ['1 ERROR #d81b60'], 'a.js');
  fires('html = "<ul>";\nvar tint = "#d81b60";\nfor (var i = 0; i < n; i++) html += "<li>" + i + "</li>";\nhtml += "</ul>";\n', ['2 ERROR #d81b60'], 'a.js');
  fires("const a = \"<p>\", b = '#d81b60', c = \"</p>\";\n", ['1 ERROR #d81b60'], 'a.js');
  fires("wrap('<em>', '#d81b60', '</em>');\n", ['1 ERROR #d81b60'], 'a.js');
  fires('const t = `<i>`; export const tint = "#d81b60"; const u = `</i>`;\n', ['1 ERROR #d81b60'], 'a.ts');
});

test('each character that code is made of ends the excuse: a quote, a backtick, ";", "=", "("', () => {
  fires("export const A = () => <p>Don't reopen #1234</p>;\n", ['1 ERROR #1234']);
  fires('export const A = () => <p>He said "see #abc123" yesterday</p>;\n', ['1 ERROR #abc123']);
  fires('const s = "<p>run `x` then #abc123</p>";\n', ['1 ERROR #abc123']);
  fires('export const A = () => <p>done; see #abc123</p>;\n', ['1 ERROR #abc123']);
  fires('export const A = () => <p>ref=#abc123</p>;\n', ['1 ERROR #abc123']);
  fires('export const A = () => <p>fixed (see #abc123)</p>;\n', ['1 ERROR #abc123']);
  // Only the side that holds the character: the other side of the same element is still text.
  fires('export const A = () => <p>ref #abc123 <b>x</b> and (again) #def456</p>;\n', ['1 ERROR #def456']);
});

// ---------------------------------------------------------------- a value that is only a colour
test('text or a text attribute that is nothing but a hex is a value handed over, not copy', () => {
  fires('export const A = () => <Chip>#d81b60</Chip>;\n', ['1 ERROR #d81b60']);
  fires('export const A = () => <text>\n  #d81b60\n</text>;\n', ['2 ERROR #d81b60']);
  fires('export const A = () => <Swatch title="#d81b60" />;\n', ['1 ERROR #d81b60']);
  fires("export const A = () => <ColorInput alt='#d81b60' aria-label=\" #7b1fa2 \" />;\n", ['1 ERROR #d81b60', '1 ERROR #7b1fa2']);
  fires('export const A = () => <Legend title={"#d81b60"} placeholder={\'#7b1fa2\'} alt={`#00897b`} />;\n', ['1 ERROR #d81b60', '1 ERROR #7b1fa2', '1 ERROR #00897b']);
  fires('export const A = () => <stop key="#d81b60" stopColor={c} />;\n', ['1 ERROR #d81b60']);
  fires('export const A = () => <option value="#d81b60">#d81b60</option>;\n', ['1 ERROR #d81b60']);
  fires("const xml = '<color name=\"brand\">#d81b60</color>';\n", ['1 ERROR #d81b60'], 'a.js');
  fires('export const A = () => <li>#abc <b>x</b> #def</li>;\n', ['1 ERROR #abc', '1 ERROR #def']);
  // A hex with a word beside it is copy as before.
  quiet('export const A = () => <Chip>Ticket #1234</Chip>;\n');
  quiet('export const A = () => <Swatch title="Card #d81b60" alt={"no. #abc123"} />;\n');
});

// ---------------------------------------------------------------- what looks like a tag and is not one
test('a self-closing tag opens no element, and an attribute glued to the one before it makes no tag', () => {
  fires('const s = "<br/>ref #1234</br>";\n', ['1 ERROR #1234'], 'a.js');
  fires('export const A = () => <a href="x"title="ref #abc123">y</a>;\n', ['1 ERROR #abc123']);
});

test('a type argument is not a tag: the value after it fires', () => {
  fires('const [c, setC] = useState<string>("#d81b60");\n', ['1 ERROR #d81b60']);
  fires('function pick<T>(a = "#d81b60") { return a; }\n', ['1 ERROR #d81b60'], 'a.ts');
  fires('const f = <T extends object>(a: T) => "#d81b60";\n', ['1 ERROR #d81b60']);
  fires('const ref = useRef<Modal>("#d81b60");\nexport const A = () => <Modal title="x">hi</Modal>;\n', ['1 ERROR #d81b60']);
  fires('const seen = new Map<string, string>([["a", "#d81b60"]]);\nexport const A = () => <string>x</string>;\n', ['1 ERROR #d81b60']);
});

test('a name that also follows a "<" that is no tag is out of the element rule for the file', () => {
  quiet('export const A = () => <b>ticket #1234</b>;\n');
  fires('const lt = (a, b) => a <b;\nexport const A = () => <b>ticket #1234</b>;\n', ['2 ERROR #1234']);
});

test('code between two elements is not text: only text beside an element\'s own tags is excused', () => {
  fires('const a = <p>x</p>; const c = "#d81b60"; const b = <p>y</p>;\n', ['1 ERROR #d81b60']);
  fires('export const A = () => <ul>{ok ? <A /> : render("#d81b60", { size: 2 })}</ul>;\n', ['1 ERROR #d81b60']);
  fires('export const A = () => <li><b>x</b> ticket #1234 <i>y</i></li>;\n', ['1 ERROR #1234']);
});

test('the text of a style or script element is code, not copy, in any case of the name', () => {
  fires('const t = html`<style>p, #abc123 { margin: 0 }</style>`;\n', ['1 ERROR #abc123']);
  fires('const t = html`<STYLE>p, #abc123 { margin: 0 }</STYLE>`;\n', ['1 ERROR #abc123']);
  fires('const t = html`<Script>go, #abc123 {}</Script>`;\n', ['1 ERROR #abc123']);
});

// ---------------------------------------------------------------- what the lint cannot tell apart stays a finding
test('a fragment after a path, a selector and a private name fire: a string or a name is not a position', () => {
  fires('export const A = () => <Link to="/issues#dead00">x</Link>;\n', ['1 ERROR #dead00']);
  fires('export const load = () => fetch("https://example.test/a/b#abc123");\n', ['1 ERROR #abc123']);
  fires('const c = "/#d81b60"; const d = "x/y#d81b61";\n', ['1 ERROR #d81b60', '1 ERROR #d81b61']);
  fires('const el = document.querySelector("#fade");\n', ['1 ERROR #fade']);
  fires('export class Store {\n  #add = 0;\n  #bad() { return 1; }\n  static #cafe = new Map();\n}\n', ['2 ERROR #add', '3 ERROR #bad', '4 ERROR #cafe'], 'store.js');
});

test('a hex glued to a css value fires: after a ")", a word, a query value, a ";"', () => {
  fires('const s = { background: "url(/img/a.png)#ff0011", border: "1px solid#cc0011" };\n', ['1 ERROR #ff0011', '1 ERROR #cc0011']);
  fires('export const A = () => <img alt="" src="/swatch?fill=#ff0022" className="group-hover/item:bg-#ff0033" />;\n', ['1 ERROR #ff0022', '1 ERROR #ff0033']);
  fires('const css = "a{aspect-ratio:16/9;border:solid#cc0044}";\n', ['1 ERROR #cc0044']);
});

// ---------------------------------------------------------------- raw colours: every one still fires
// The eleven places measured as caught before this reader existed, in one file, line by line.
const CAUGHT = `import { cva } from "cva";
const cls = "bg-[#a1b2c3]";
const button = cva("p-2 bg-[#2a2b2c]", { variants: { tone: { danger: "bg-[#3a3b3c]" } } });
export function A() {
  return (
    <div className="bg-[#aabbcc]">
      <p className={cn("p-2", "bg-[#123456]")}>x</p>
      <p className={cls} style={{ color: '#ff0011' }}>y</p>
      <Card containerClassName="bg-[#0a0b0c]" tw="text-[#0d0e0f]" />
      <i className="shadow-[0_1px_0_#0a0b0d]" />
      <b className="bg-[rgb(255,0,0)]" />
    </div>
  );
}
`;
test('a class string, a class helper, a variable, a style object, another class prop and a variant table still fire', () => {
  fires(CAUGHT, [
    '2 ERROR #a1b2c3', '3 ERROR #2a2b2c', '3 ERROR #3a3b3c', '6 ERROR #aabbcc', '7 ERROR #123456',
    '8 ERROR #ff0011', '9 ERROR #0a0b0c', '9 ERROR #0d0e0f', '10 ERROR #0a0b0d', '11 ERROR #ff0000',
  ]);
});

test('a paint attribute and a colour prop still fire, in every quoting', () => {
  fires('export const A = () => <path fill="#1a2b3c" stroke={\'#0a0b0c\'} />;\nexport const B = () => <Icon color={`#ff0011`} bg="#00ff11" />;\n',
    ['1 ERROR #1a2b3c', '1 ERROR #0a0b0c', '2 ERROR #ff0011', '2 ERROR #00ff11']);
});

test('a css value in a string still fires: a border, a shadow, a gradient', () => {
  fires('export const A = () => <Box border="1px solid #cc0011" boxShadow="0 0 0 1px #0a0b0d" />;\nconst s = { border: "1px solid #cc0022", background: "linear-gradient(90deg, #aa0011, #bb0022 60%)" };\n',
    ['1 ERROR #cc0011', '1 ERROR #0a0b0d', '2 ERROR #cc0022', '2 ERROR #aa0011', '2 ERROR #bb0022']);
});

test('a styled template still fires on every line, after a nested block and inside a nested template', () => {
  const source = 'const Box = styled.div`\n  color: #ff0011;\n  .a { margin: 0; }\n  border: 1px solid #00ff11;\n  ${(p) => p.on && `outline-color: #ff0022;`}\n  > span { fill: #ff0033 }\n`;\n';
  fires(source, ['2 ERROR #ff0011', '4 ERROR #00ff11', '5 ERROR #ff0022', '6 ERROR #ff0033']);
});

test('a styled template still fires where the expression destructures its props', () => {
  const source = 'const Box = styled.div`\n  ${({ theme }) => theme.on && `border: 1px solid #ff0055;`}\n  color: #ff0044;\n`;\n';
  fires(source, ['2 ERROR #ff0055', '3 ERROR #ff0044']);
});

test('a colour handed to a function, kept in a list or set on a style still fires', () => {
  const source = 'setColor("#ff0011");\nconst palette = ["#aa0011", "#bb0022"];\nel.style.color = "#cc0033";\nconst one = ["#dd0044"];\n';
  fires(source, ['1 ERROR #ff0011', '2 ERROR #aa0011', '2 ERROR #bb0022', '3 ERROR #cc0033', '4 ERROR #dd0044'], 'a.js');
});

test('white and black keep their carve-out: a warning', () => {
  fires('export const clean = (item) => item.replace("#ffffff", "");\nexport const A = () => <p style={{ color: "#000" }}>x</p>;\n', ['1 WARN #ffffff', '2 WARN #000']);
});

// ---------------------------------------------------------------- time
// Every "<" that opens a name is read as a possible tag. MEASURED on 200,000 lines of
// `<p className="…">It's #n</p>`: under a second; the earlier per-line string mask took as long.
test('200,000 short elements are read in time', () => {
  const source = Array.from({ length: 200_000 }, (_, i) => `<p className="text-[#${['d81b60', '7b1fa2', '00897b'][i % 3]}]">Item #${i}</p>`).join('\n');
  const started = Date.now();
  assert.equal(lint(source).length, 3);
  assert.ok(Date.now() - started < 20_000, `lint took ${Date.now() - started} ms`);
});

// A "<name" with no ">" after it is read to a fixed length, not to the end of the file. MEASURED on
// 20,000 such lines: 22 s read to the end. The case is 30,000 lines of each of three shapes.
test('30,000 comparisons written like an opening tag, and 30,000 tags that never close, are read in time', () => {
  for (const line of ['if (a <b && c) x();', '<a b={{', '<a title={`']) {
    const source = `${`${line}\n`.repeat(30_000)}const c = "#d81b60";\n`;
    const started = Date.now();
    assert.deepEqual(lint(source), ['30001 ERROR #d81b60'], line);
    assert.ok(Date.now() - started < 15_000, `${line}: lint took ${Date.now() - started} ms`);
  }
});

// ---------------------------------------------------------------- the rules are for script files only
test('a script written inside a page is read as before: markup in its strings excuses nothing', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-jsx-page-'));
  try {
    writeFileSync(path.join(dir, 'design-lock.json'), BASE_LOCK);
    writeFileSync(path.join(dir, 'screen.html'), '<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>t</title>\n</head>\n<body>\n<p>x</p>\n<script>var s = "<p>ticket #1234</p>";</script>\n</body>\n</html>\n');
    assert.deepEqual(rawHexOf(dir).map((x) => `${x.file}:${x.line} ${x.level}`), ['screen.html:8 ERROR']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a stylesheet and a page are read as before: a hex in a rule still fires', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-jsx-css-'));
  try {
    writeFileSync(path.join(dir, 'design-lock.json'), BASE_LOCK);
    writeFileSync(path.join(dir, 'a.css'), '.a { color: #ff0011; }\n');
    writeFileSync(path.join(dir, 'screen.html'), '<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>t</title>\n<style>.b { color: #ff0022; }</style>\n</head>\n<body>\n<p>x</p>\n</body>\n</html>\n');
    assert.deepEqual(rawHexOf(dir).map((x) => `${x.file}:${x.line} ${x.level}`).sort(), ['a.css:1 ERROR', 'screen.html:5 ERROR']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
