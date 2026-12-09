// fresh start on every page load: wipe previous session activity (theme and pane sizes are kept)
try { ["ritikql_db", "ritikql_db_v2", "ritikql_sql", "ritikql_hist"].forEach(k => localStorage.removeItem(k)); } catch (e) {}

const SQLJS = "https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/";
const $ = id => document.getElementById(id);
let SQL, db, lastResult = null, msgs = [];

const SEED = `
CREATE TABLE customers (customer_id INTEGER PRIMARY KEY, first_name VARCHAR(40), last_name VARCHAR(40), age INTEGER, country VARCHAR(20));
INSERT INTO customers VALUES (1,'John','Doe',31,'USA'),(2,'Robert','Luna',22,'USA'),(3,'David','Robinson',22,'UK'),(4,'John','Reinhardt',25,'UK'),(5,'Betty','Doe',28,'UAE');
CREATE TABLE orders (order_id INTEGER PRIMARY KEY, item VARCHAR(40), amount INTEGER, customer_id INTEGER REFERENCES customers(customer_id));
INSERT INTO orders VALUES (1,'Keyboard',400,4),(2,'Mouse',300,4),(3,'Monitor',12000,3),(4,'Keyboard',400,1),(5,'Mousepad',250,2);
CREATE TABLE shippings (shipping_id INTEGER PRIMARY KEY, status VARCHAR(20), customer INTEGER REFERENCES customers(customer_id));
INSERT INTO shippings VALUES (1,'Pending',2),(2,'Pending',4),(3,'Delivered',3),(4,'Pending',5),(5,'Delivered',1);
`;

const EXAMPLES = {
  "Basics": [
    ["Select all", "SELECT * FROM customers;"],
    ["Where + and/or", "SELECT * FROM customers\nWHERE country = 'usa' OR age > 25;"],
    ["Like / in / between", "SELECT * FROM customers\nWHERE first_name LIKE 'j%' OR country IN ('uk','uae')\n  OR age BETWEEN 22 AND 25;"],
    ["Order + limit", "SELECT * FROM orders ORDER BY amount DESC LIMIT 3;"],
    ["Distinct", "SELECT DISTINCT country FROM customers;"],
    ["Null check", "SELECT * FROM customers c\nLEFT JOIN orders o ON c.customer_id = o.customer_id\nWHERE o.order_id IS NULL;"]],
  "Joins": [
    ["Inner join", "SELECT c.first_name, o.item, o.amount\nFROM customers c\nINNER JOIN orders o ON c.customer_id = o.customer_id;"],
    ["Left join", "SELECT c.first_name, o.item\nFROM customers c\nLEFT JOIN orders o ON c.customer_id = o.customer_id;"],
    ["Right join", "SELECT o.item, c.first_name\nFROM orders o\nRIGHT JOIN customers c ON o.customer_id = c.customer_id;"],
    ["Full outer join", "SELECT c.first_name, o.item\nFROM customers c\nFULL OUTER JOIN orders o ON c.customer_id = o.customer_id;"],
    ["Cross join", "SELECT c.first_name, o.item\nFROM customers c CROSS JOIN orders o;"],
    ["Self join", "SELECT a.first_name, b.first_name, a.country\nFROM customers a\nJOIN customers b ON a.country = b.country AND a.customer_id < b.customer_id;"],
    ["Customers + shippings", "SELECT c.first_name, s.shipping_id, s.status\nFROM customers c\nJOIN shippings s ON s.customer = c.customer_id;"],
    ["Three tables", "SELECT c.first_name, o.item, o.amount, s.status\nFROM customers c\nJOIN orders o ON o.customer_id = c.customer_id\nJOIN shippings s ON s.customer = c.customer_id;"],
    ["Natural join", "SELECT * FROM customers NATURAL JOIN orders;"],
    ["Unmatched rows only", "SELECT c.first_name\nFROM customers c\nLEFT JOIN orders o ON c.customer_id = o.customer_id\nWHERE o.order_id IS NULL;"]],
  "Aggregates": [
    ["Count / sum / avg", "SELECT COUNT(*), SUM(amount), AVG(amount), MIN(amount), MAX(amount) FROM orders;"],
    ["Group by", "SELECT country, COUNT(*) AS total, AVG(age) AS avg_age\nFROM customers GROUP BY country;"],
    ["Having", "SELECT customer_id, COUNT(*) AS n, SUM(amount) AS spent\nFROM orders GROUP BY customer_id HAVING COUNT(*) > 1;"],
    ["Join + group by", "SELECT c.first_name, SUM(o.amount) AS spent\nFROM customers c\nJOIN orders o ON o.customer_id = c.customer_id\nGROUP BY c.customer_id;"]],
  "Subqueries & more": [
    ["Subquery in where", "SELECT * FROM orders\nWHERE amount > (SELECT AVG(amount) FROM orders);"],
    ["Correlated subquery", "SELECT first_name, age, country FROM customers c\nWHERE age = (SELECT MAX(age) FROM customers WHERE country = c.country);"],
    ["In (subquery)", "SELECT * FROM customers\nWHERE customer_id IN (SELECT customer FROM shippings WHERE status = 'pending');"],
    ["Exists", "SELECT * FROM customers c\nWHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);"],
    ["Union", "SELECT country FROM customers\nUNION\nSELECT status FROM shippings;"],
    ["Intersect / except", "SELECT customer_id FROM customers\nEXCEPT\nSELECT customer_id FROM orders;"],
    ["CTE", "WITH spent AS (\n  SELECT customer_id, SUM(amount) AS total FROM orders GROUP BY customer_id\n)\nSELECT c.first_name, s.total FROM spent s JOIN customers c ON c.customer_id = s.customer_id;"],
    ["Window: rank", "SELECT first_name, country, age,\n  RANK() OVER (PARTITION BY country ORDER BY age DESC) AS rnk\nFROM customers;"],
    ["Case when", "SELECT item, amount,\n  CASE WHEN amount >= 10000 THEN 'high' WHEN amount >= 350 THEN 'mid' ELSE 'low' END AS grade\nFROM orders;"],
    ["String functions", "SELECT UPPER(first_name), LENGTH(last_name), SUBSTR(last_name,1,3), CONCAT(first_name,' ',last_name) FROM customers;"],
    ["Date functions", "SELECT NOW(), CURDATE(), YEAR(CURDATE()), MONTH(CURDATE()), DAY(CURDATE());"]],
  "DML": [
    ["Insert", "INSERT INTO customers VALUES (6,'Aman','Verma',20,'India');"],
    ["Update", "UPDATE orders SET amount = amount + 100 WHERE item = 'mouse';"],
    ["Delete", "DELETE FROM shippings WHERE status = 'delivered';"]],
  "DDL": [
    ["Create table", "CREATE TABLE students (\n  roll INTEGER PRIMARY KEY,\n  name VARCHAR(30) NOT NULL,\n  marks INTEGER CHECK (marks BETWEEN 0 AND 100),\n  customer_id INTEGER REFERENCES customers(customer_id)\n);"],
    ["Alter: add column", "ALTER TABLE students ADD (city VARCHAR(20));"],
    ["Alter: rename", "ALTER TABLE students RENAME TO pupils;"],
    ["Create view", "CREATE VIEW big_orders AS SELECT * FROM orders WHERE amount > 300;"],
    ["Create index", "CREATE INDEX idx_item ON orders(item);"],
    ["Truncate", "TRUNCATE TABLE students;"],
    ["Drop", "DROP TABLE IF EXISTS students;"]],
  "Commands": [
    ["Show tables", "SHOW TABLES;"],
    ["Describe", "DESCRIBE customers;"],
    ["Help", "HELP;"]]
};

/* ---------- engine ---------- */
function mk(n, f) {
  const a = Array.from({ length: n }, (_, i) => "a" + i).join(",");
  return new Function("f", `return function(${a}){return f(...arguments)}`)(f);
}
function registerFns() {
  const reg = (name, n, f) => db.create_function(name, mk(n, f));
  const nn = a => a.some(x => x === null);
  for (let n = 1; n <= 10; n++) reg("concat", n, (...a) => a.map(x => x ?? "").join(""));
  const today = () => new Date().toISOString().slice(0, 10);
  reg("now", 0, () => new Date().toISOString().replace("T", " ").slice(0, 19));
  reg("curdate", 0, today);
  reg("sysdate", 0, () => new Date().toISOString().replace("T", " ").slice(0, 19));
  const d = s => new Date(String(s).slice(0, 10));
  reg("year", 1, s => s === null ? null : d(s).getUTCFullYear());
  reg("month", 1, s => s === null ? null : d(s).getUTCMonth() + 1);
  reg("day", 1, s => s === null ? null : d(s).getUTCDate());
  reg("datediff", 2, (a, b) => nn([a, b]) ? null : Math.round((d(a) - d(b)) / 864e5));
  reg("reverse", 1, s => s === null ? null : String(s).split("").reverse().join(""));
  reg("lpad", 3, (s, n, p) => s === null ? null : String(s).padStart(n, p).slice(-n === 0 ? undefined : undefined).slice(0, Math.max(n, 0)));
  reg("rpad", 3, (s, n, p) => s === null ? null : String(s).padEnd(n, p).slice(0, Math.max(n, 0)));
  reg("floor", 1, x => x === null ? null : Math.floor(x));
  reg("ceil", 1, x => x === null ? null : Math.ceil(x));
  reg("ceiling", 1, x => x === null ? null : Math.ceil(x));
  reg("sqrt", 1, x => x === null ? null : Math.sqrt(x));
  reg("power", 2, (a, b) => nn([a, b]) ? null : Math.pow(a, b));
  reg("pow", 2, (a, b) => nn([a, b]) ? null : Math.pow(a, b));
  reg("mod", 2, (a, b) => nn([a, b]) || b === 0 ? null : a % b);
  reg("sign", 1, x => x === null ? null : Math.sign(x));
  reg("nvl", 2, (a, b) => a ?? b);
  reg("left", 2, (s, n) => s === null ? null : String(s).slice(0, n));
  reg("instr", 2, (s, t) => nn([s, t]) ? null : String(s).indexOf(t) + 1);
}
function save() {
  try {
    const u = db.export(); let s = "";
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    localStorage.setItem("ritikql_db_v2", btoa(s));
  } catch (e) {}
}
function load() {
  try {
    const s = localStorage.getItem("ritikql_db_v2");
    if (s) return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  } catch (e) {}
  return null;
}
function openDb(data) {
  db = data ? new SQL.Database(data) : new SQL.Database();
  registerFns();
  if (!data) { db.exec(SEED.replace(/CREATE TABLE (\w+) \(([^;]*?)\);/g, (m) => translateCreate(m))); save(); }
}

/* ---------- sql handling ---------- */
function splitSQL(t) {
  const out = []; let cur = "", q = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i], n = t[i + 1];
    if (q) { cur += c; if (c === q) { if (n === q) { cur += n; i++; } else q = null; } continue; }
    if (c === "'" || c === '"' || c === "`") { q = c; cur += c; continue; }
    if (c === "-" && n === "-") { while (i < t.length && t[i] !== "\n") i++; cur += " "; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < t.length && !(t[i] === "*" && t[i + 1] === "/")) i++; i++; cur += " "; continue; }
    if (c === ";") { if (cur.trim()) out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function topSplit(s) {
  const r = []; let d = 0, cur = "", q = null;
  for (const c of s) {
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === "'") { q = c; cur += c; continue; }
    if (c === "(") d++; if (c === ")") d--;
    if (c === "," && d === 0) { r.push(cur.trim()); cur = ""; } else cur += c;
  }
  if (cur.trim()) r.push(cur.trim());
  return r;
}
function translateCreate(s) {
  // text columns compare without case sensitivity
  s = s.replace(/\b(N?VARCHAR2?|CHAR|N?CHAR|TEXT|CLOB)\s*(\(\s*\d+\s*(?:,\s*\d+\s*)?\))?(?![^,()]*COLLATE)/gi, (m) => m + " COLLATE NOCASE");
  return s.replace(/\bAUTO_INCREMENT\b/gi, "").replace(/\)\s*ENGINE\s*=\s*\w+[^;]*$/i, ")");
}
function translate(st) {
  let m;
  if (/^show\s+tables$/i.test(st)) return ["SELECT name AS \"Tables\" FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name"];
  if (/^show\s+databases$/i.test(st)) return ["SELECT 'ritikql' AS \"Database\""];
  if (/^(use|set)\s/i.test(st)) return [];
  if (m = st.match(/^(?:describe|desc|show\s+columns\s+from)\s+(\w+)$/i))
    return [`SELECT name AS "Field", type AS "Type", CASE WHEN "notnull" THEN 'NO' ELSE 'YES' END AS "Null", CASE WHEN pk THEN 'PRI' ELSE '' END AS "Key", dflt_value AS "Default" FROM pragma_table_info('${m[1]}')`];
  if (m = st.match(/^truncate\s+(?:table\s+)?(\w+)$/i)) return [`DELETE FROM ${m[1]}`];
  if (/^create\s+(or\s+replace\s+)?table/i.test(st)) return [translateCreate(st.replace(/^create\s+or\s+replace/i, "CREATE"))];
  if (m = st.match(/^alter\s+table\s+(\w+)\s+add\s+(?:column\s+)?\((.+)\)$/is))
    return topSplit(m[2]).map(c => `ALTER TABLE ${m[1]} ADD COLUMN ${translateCreate(c)}`);
  if (m = st.match(/^alter\s+table\s+(\w+)\s+add\s+(?:column\s+)?(.+)$/is) && !/^(constraint|primary|foreign|unique|check)/i.test(m[2]))
    return [`ALTER TABLE ${m[1]} ADD COLUMN ${translateCreate(m[2])}`];
  if (m = st.match(/^alter\s+table\s+(\w+)\s+(?:modify|alter)\s+/i))
    return ["__ERR__MODIFY/ALTER column type is not supported by SQLite. Create a new table, copy data with INSERT ... SELECT, then drop the old one."];
  return [st];
}
function hint(e) {
  const m = String(e.message || e);
  if (/no such table/i.test(m)) return "Run SHOW TABLES; to see what exists.";
  if (/no such column/i.test(m)) return "Run DESCRIBE tablename; to see its columns.";
  if (/syntax error/i.test(m)) return "Check commas, brackets, quotes and keyword spelling near the position above.";
  if (/ambiguous/i.test(m)) return "Prefix the column with a table alias, e.g. c.customer_id.";
  if (/UNIQUE|PRIMARY/i.test(m)) return "That key value already exists.";
  if (/NOT NULL/i.test(m)) return "A required column was left empty.";
  if (/already exists/i.test(m)) return "Use DROP TABLE first or CREATE TABLE IF NOT EXISTS.";
  return "";
}

/* ---------- run ---------- */
function run() {
  if (!db) return;
  const ta = $("sql");
  const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
  const text = sel || ta.value;
  const stmts = splitSQL(text);
  if (!stmts.length) return;
  msgs = []; const sets = []; let changed = false;
  const t0 = performance.now();
  for (const st of stmts) {
    const t1 = performance.now();
    try {
      if (st.toLowerCase() === "ritik17102007") { toggleBasics(); msgs.push({ ok: 1, t: "OK: statement executed", s: "" }); continue; }
      const parts = translate(st);
      if (st.toLowerCase().replace(/\s+/g, "") === "help") { msgs.push({ ok: 1, t: HELP }); continue; }
      if (parts[0] && parts[0].startsWith("__ERR__")) throw new Error(parts[0].slice(7));
      let rows = 0, got = false;
      for (const p of parts) {
        const r = db.exec(p);
        if (r.length) { r.forEach(x => sets.push({ ...x, sql: st })); got = true; }
        else if (!/^(select|with|pragma|explain|values)/i.test(p)) { rows += db.getRowsModified(); changed = true; }
      }
      const ms = (performance.now() - t1).toFixed(1);
      if (got) msgs.push({ ok: 1, t: `OK: ${sets[sets.length - 1].values.length} row(s) returned`, s: st, ms });
      else if (/^(insert|update|delete|truncate)/i.test(st)) msgs.push({ ok: 1, t: `OK: ${rows} row(s) affected`, s: st, ms });
      else msgs.push({ ok: 1, t: "OK: statement executed", s: st, ms });
    } catch (e) {
      msgs.push({ ok: 0, t: String(e.message || e), s: st, h: hint(e) });
      break;
    }
  }
  if (changed) save();
  lastResult = sets.length ? sets[sets.length - 1] : null;
  renderOut(sets);
  const bad = msgs.some(m => !m.ok);
  $("status").textContent = (bad ? "Error" : "Done") + " · " + (performance.now() - t0).toFixed(1) + " ms";
  switchTab(sets.length && !bad ? "res" : "msg");
  addHistory(text.trim());
  renderTables();
}
const HELP = `RitikQL runs real SQLite in your browser.
• Keywords and names are case-insensitive. Text comparisons ignore case too ('usa' = 'USA').
• Supported: SELECT, all joins (INNER, LEFT, RIGHT, FULL OUTER, CROSS, NATURAL), GROUP BY, HAVING, subqueries, UNION/INTERSECT/EXCEPT, CTEs, window functions, CASE, views, indexes, transactions.
• DDL/DML: CREATE/ALTER/DROP TABLE, INSERT, UPDATE, DELETE, TRUNCATE.
• Commands: SHOW TABLES, SHOW DATABASES, DESCRIBE table.
• MySQL-style functions: CONCAT, NOW, CURDATE, YEAR, MONTH, DAY, DATEDIFF, LPAD, RPAD, FLOOR, CEIL, POWER, MOD, NVL.
• Ctrl+Enter runs everything, or only the selected text.
• Not supported: ALTER TABLE ... MODIFY, stored procedures, PL/SQL.`;

let tab = "res", lastSets = [];
function esc(s) { return String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
function renderOut(sets) {
  if (sets) lastSets = sets;
  const o = $("out");
  if (tab === "msg") {
    o.innerHTML = msgs.length ? msgs.map(m => `<div class="msg ${m.ok ? "ok" : "err"}">${esc(m.t)}${m.h ? `\n${esc(m.h)}` : ""}${m.s ? `<small>${esc(m.s.length > 140 ? m.s.slice(0, 140) + "…" : m.s)}${m.ms ? " · " + m.ms + " ms" : ""}</small>` : ""}</div>`).join("") : `<div class="empty">No messages yet.</div>`;
    return;
  }
  if (!lastSets.length) { o.innerHTML = `<div class="empty">${msgs.length ? "No result set. Check the Messages tab." : "Run a query to see results here."}</div>`; return; }
  o.innerHTML = lastSets.map(r => {
    const cap = r.values.slice(0, 1000);
    return `<div class="rs"><div class="meta">${r.values.length} row(s)${r.values.length > 1000 ? " · showing first 1000" : ""}</div><table><thead><tr>${r.columns.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${cap.map(row => `<tr>${row.map(v => v === null ? `<td class="null">NULL</td>` : `<td class="${typeof v === "number" ? "num" : ""}">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }).join("");
}
function switchTab(t) {
  tab = t;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("on", b.dataset.t === t));
  renderOut();
}

/* ---------- side panels ---------- */
function renderTables() {
  const box = $("tables");
  try {
    const r = db.exec("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name");
    const list = r.length ? r[0].values : [];
    box.innerHTML = list.length ? list.map(([n, ty]) => {
      let cnt = "", cols = "";
      try { cnt = db.exec(`SELECT COUNT(*) FROM "${n}"`)[0].values[0][0]; } catch (e) {}
      try { cols = db.exec(`PRAGMA table_info("${n}")`)[0].values.map(c => `${esc(c[1])}<i>${esc(c[2] || "")}</i>${c[5] ? "<em>PK</em>" : ""}`).join("<br>"); } catch (e) {}
      return `<details><summary><b>${esc(n)}</b><span>${ty === "view" ? "view" : cnt + " rows"}</span></summary><div class="cols">${cols}<br><a data-q="SELECT * FROM ${n};">Preview</a></div></details>`;
    }).join("") : `<div class="empty">No tables.</div>`;
  } catch (e) {}
}
function addHistory(t) {
  let h = JSON.parse(localStorage.getItem("ritikql_hist") || "[]");
  h = [t, ...h.filter(x => x !== t)].slice(0, 30);
  localStorage.setItem("ritikql_hist", JSON.stringify(h));
  renderHistory();
}
function renderHistory() {
  const h = JSON.parse(localStorage.getItem("ritikql_hist") || "[]");
  $("history").innerHTML = h.length ? h.map((x, i) => `<div data-i="${i}" title="${esc(x)}">${esc(x.replace(/\s+/g, " "))}</div>`).join("") : `<div class="empty">Nothing yet.</div>`;
}
function renderExamples() {
  $("examples").innerHTML = Object.entries(EXAMPLES).map(([g, items]) => `<div class="grp">${g}</div>` + items.map(([n], i) => `<div class="ex" data-g="${g}" data-i="${i}">${n}</div>`).join("")).join("");
}

/* ---------- editor ---------- */
const ta = () => $("sql");
function setSQL(v) { ta().value = v; gutter(); ta().focus(); localStorage.setItem("ritikql_sql", v); }
function gutter() {
  const n = ta().value.split("\n").length;
  $("gutter").textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
  paint();
}
const KW = "select|from|where|group by|order by|having|limit|offset|insert into|values|update|set|delete from|create table|alter table|drop table|inner join|left outer join|right outer join|full outer join|left join|right join|full join|cross join|natural join|join|on|and|or|not|in|is|null|like|between|exists|as|distinct|union all|union|intersect|except|case|when|then|else|end|with|over|partition by|asc|desc|primary key|foreign key|references|default|unique|check|view|index|if|add|column|rename to|to|truncate table|collate|nocase";
function format() {
  const re = new RegExp(`('(?:[^']|'')*'|"[^"]*"|--[^\\n]*)|\\b(${KW})\\b`, "gi");
  let v = ta().value.replace(re, (m, lit, kw) => lit ? lit : kw.toUpperCase());
  v = v.replace(/[ \t]+\n/g, "\n").replace(/([^\n])\s+(FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|UNION ALL|UNION|INTERSECT|EXCEPT)\b(?=(?:[^']*'[^']*')*[^']*$)/g, "$1\n$2");
  setSQL(v);
}
function csv() {
  if (!lastResult) return;
  const q = v => v === null ? "" : /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
  const t = [lastResult.columns, ...lastResult.values].map(r => r.map(q).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([t], { type: "text/csv" }));
  a.download = "result.csv"; a.click();
}

/* ---------- init ---------- */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("ritikql_theme", t); } catch (e) {}
}
function initTheme() {
  const sel = $("theme");
  sel.value = document.documentElement.dataset.theme || "dark";
  if (sel.value !== document.documentElement.dataset.theme) sel.value = "dark";
  sel.onchange = () => applyTheme(sel.value);
}
function initSplit() {
  const root = document.documentElement;
  [["splitL", "--lw", 1, 260], ["splitR", "--rw", -1, 340]].forEach(([id, v, dir, def]) => {
    const h = $(id); if (!h) return;
    try { const s = localStorage.getItem("ritikql" + v); if (s) root.style.setProperty(v, s); } catch (e) {}
    h.addEventListener("pointerdown", e => {
      e.preventDefault(); h.setPointerCapture(e.pointerId);
      const sx = e.clientX, start = parseInt(getComputedStyle(root).getPropertyValue(v)) || def;
      const mv = ev => {
        const w = Math.max(170, Math.min(innerWidth * 0.4, start + dir * (ev.clientX - sx)));
        root.style.setProperty(v, w + "px");
      };
      const up = () => {
        h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up);
        try { localStorage.setItem("ritikql" + v, root.style.getPropertyValue(v)); } catch (e) {}
      };
      h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up);
    });
    h.addEventListener("dblclick", () => {
      root.style.removeProperty(v);
      try { localStorage.removeItem("ritikql" + v); } catch (e) {}
    });
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  initTheme(); initSplit();
  renderExamples(); renderHistory();
  ta().value = localStorage.getItem("ritikql_sql") || "SELECT * FROM customers;";
  gutter();
  ta().addEventListener("input", () => { gutter(); localStorage.setItem("ritikql_sql", ta().value); });
  ta().addEventListener("scroll", () => { $("gutter").scrollTop = ta().scrollTop; $("hl").scrollTop = ta().scrollTop; $("hl").scrollLeft = ta().scrollLeft; });
  $("er").onclick = openER;
  $("erClose").onclick = closeER;
  $("erModal").addEventListener("click", e => { if (e.target.id === "erModal") closeER(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeER(); });
  ta().addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); }
    else if (e.key === "F2") { e.preventDefault(); format(); }
    else if (e.key === "Tab") {
      e.preventDefault();
      const s = ta().selectionStart;
      ta().setRangeText("  ", s, ta().selectionEnd, "end");
      gutter();
    }
  });
  $("run").onclick = run;
  $("fmt").onclick = format;
  $("copy").onclick = () => navigator.clipboard.writeText(ta().value);
  $("clear").onclick = () => setSQL("");
  $("csv").onclick = csv;
  $("clearHist").onclick = () => { localStorage.removeItem("ritikql_hist"); renderHistory(); };
  $("resetDb").onclick = () => {
    if (!confirm("Restore the sample tables? Your own tables and changes will be lost.")) return;
    localStorage.removeItem("ritikql_db_v2"); openDb(null); renderTables(); lastSets = []; msgs = []; renderOut();
    $("status").textContent = "Sample data restored";
  };
  document.querySelectorAll(".tab").forEach(b => b.onclick = () => switchTab(b.dataset.t));
  $("examples").onclick = e => { const x = e.target.closest(".ex"); if (x) setSQL(EXAMPLES[x.dataset.g][x.dataset.i][1]); };
  $("history").onclick = e => { const x = e.target.closest("[data-i]"); if (x) setSQL(JSON.parse(localStorage.getItem("ritikql_hist"))[x.dataset.i]); };
  $("tables").onclick = e => { const a = e.target.closest("a[data-q]"); if (a) { setSQL(a.dataset.q); run(); } };
  try {
    SQL = await initSqlJs({ locateFile: f => SQLJS + f });
    let data = load();
    try { openDb(data); db.exec("SELECT 1 FROM sqlite_master"); } catch (e) { localStorage.removeItem("ritikql_db_v2"); openDb(null); }
    renderTables();
    $("status").textContent = "Ready · SQLite " + db.exec("select sqlite_version()")[0].values[0][0];
  } catch (e) {
    $("status").textContent = "Could not load SQL engine (check internet)";
  }
});

let showBasics = false;
function toggleBasics() {
  showBasics = !showBasics;
  $("avail").hidden = showBasics;
  $("examples").hidden = !showBasics;
  $("rTitle").textContent = showBasics ? "Basics" : "Available Tables";
}
function renderAvail() {
  try {
    const r = db.exec("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name");
    const names = r.length ? r[0].values.map(x => x[0]) : [];
    $("avail").innerHTML = names.map(n => {
      let t = null;
      try { t = db.exec(`SELECT * FROM "${n}" LIMIT 50`)[0]; } catch (e) {}
      const body = t ? `<div style="overflow:auto"><table><thead><tr>${t.columns.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${t.values.map(row => `<tr>${row.map(v => v === null ? `<td class="null">NULL</td>` : `<td class="${typeof v === "number" ? "num" : ""}">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<div class="muted">No rows</div>`;
      return `<div class="rs"><div class="meta"><b>${esc(n)}</b></div>${body}</div>`;
    }).join("") || `<div class="empty">No tables.</div>`;
  } catch (e) {}
}
const _rt = renderTables;
renderTables = function () { _rt(); renderAvail(); };

/* ---------- syntax highlighting ---------- */
const HK = (KW + "|integer|int|varchar2|varchar|number|char|text|date|real|float|boolean|true|false|if exists|if not exists|into|full|outer|inner|left|right|cross|natural|using|all|any|some|table|database|show|tables|describe|desc|truncate|drop|alter|create|insert|delete|update|select|group|order|by|primary|key|foreign|rename|modify|current_timestamp").replace(/ /g, "\\s+");
const HLRE = new RegExp("(--[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$))|('(?:[^']|'')*(?:'|$))|(\\b\\d+(?:\\.\\d+)?\\b)|\\b(" + HK + ")\\b|(\\b[A-Za-z_]\\w*(?=\\s*\\())", "gi");
function paint() {
  const v = ta().value; let o = "", i = 0, m;
  HLRE.lastIndex = 0;
  while ((m = HLRE.exec(v))) {
    if (m[0] === "") { HLRE.lastIndex++; continue; }
    o += esc(v.slice(i, m.index));
    const cls = m[1] ? "tc" : m[2] ? "ts" : m[3] ? "tn" : m[4] ? "tk" : "tf";
    o += `<span class="${cls}">${esc(m[0])}</span>`;
    i = m.index + m[0].length;
  }
  o += esc(v.slice(i));
  $("hl").innerHTML = o + "\n";
}

/* ---------- ER diagram ---------- */
function erModel() {
  const r = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  const T = {}, order = [];
  (r.length ? r[0].values : []).forEach(([n]) => {
    let cols = [];
    try { cols = db.exec(`PRAGMA table_info("${n}")`)[0].values.map(c => ({ n: c[1], t: c[2] || "", pk: !!c[5] })); } catch (e) {}
    T[n.toLowerCase()] = { name: n, cols }; order.push(n.toLowerCase());
  });
  const ci = (t, c) => T[t].cols.findIndex(x => x.n.toLowerCase() === String(c).toLowerCase());
  const pkOf = t => { const p = T[t].cols.filter(c => c.pk); return p.length === 1 ? p[0].n : null; };
  const E = [], seen = new Set();
  const add = (a, ac, b, bc) => {
    a = a.toLowerCase(); b = b.toLowerCase();
    if (!T[a] || !T[b] || !ac || !bc || ci(a, ac) < 0 || ci(b, bc) < 0) return;
    const k = a + "." + ac.toLowerCase() + ">" + b + "." + bc.toLowerCase();
    if (seen.has(k)) return; seen.add(k); E.push([a, ac, b, bc]);
  };
  order.forEach(a => {
    try {
      const f = db.exec(`PRAGMA foreign_key_list("${T[a].name}")`);
      if (f.length) f[0].values.forEach(x => add(a, x[3], x[2], x[4] || pkOf(x[2].toLowerCase())));
    } catch (e) {}
  });
  order.forEach(a => T[a].cols.forEach(c => {
    if (c.pk) return;
    order.forEach(b => {
      if (b === a) return;
      const p = pkOf(b); if (!p) return;
      if (p.toLowerCase() === c.n.toLowerCase() || c.n.toLowerCase() + "s" === b) add(a, c.n, b, p);
    });
  }));
  add("employees", "mgr", "employees", "empno");
  return { T, order, E, ci };
}
function openER() {
  if (!db) return;
  const { T, order, E, ci } = erModel();
  const body = $("erBody");
  if (!order.length) { body.innerHTML = `<div class="empty">No tables yet.</div>`; $("erNote").textContent = ""; $("erModal").hidden = false; return; }
  const W = 210, RH = 20, HH = 28, GX = 120, GY = 50, PAD = 30;
  const cols = Math.min(3, order.length), pos = {};
  let y = PAD, rowMax = 0;
  order.forEach((t, i) => {
    const c = i % cols, h = HH + T[t].cols.length * RH;
    if (c === 0 && i) { y += rowMax + GY; rowMax = 0; }
    pos[t] = { x: PAD + c * (W + GX), y, h }; rowMax = Math.max(rowMax, h);
  });
  const width = PAD * 2 + cols * W + (cols - 1) * GX, height = y + rowMax + PAD;
  const ay = (t, c) => { const i = ci(t, c); return pos[t].y + HH + (i < 0 ? 0 : i) * RH + RH / 2 + 1; };
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
  E.forEach(([a, ac, b, bc]) => {
    const pa = pos[a], pb = pos[b], y1 = ay(a, ac), y2 = ay(b, bc);
    let sd, ed, x1, x2;
    if (a === b || pa.x === pb.x) { sd = ed = 1; x1 = pa.x + W; x2 = pb.x + W; }
    else if (pb.x > pa.x) { sd = 1; ed = -1; x1 = pa.x + W; x2 = pb.x; }
    else { sd = -1; ed = 1; x1 = pa.x; x2 = pb.x + W; }
    const d = a === b || pa.x === pb.x ? 70 : 60;
    svg += `<path class="erl" d="M${x1} ${y1} C${x1 + sd * d} ${y1} ${x2 + ed * d} ${y2} ${x2} ${y2}"/>`;
    svg += `<text class="ern" x="${x1 + sd * 10 - 3}" y="${y1 - 5}">N</text><text class="ern" x="${x2 + ed * 10 - 3}" y="${y2 - 5}">1</text>`;
  });
  order.forEach(t => {
    const p = pos[t];
    svg += `<rect class="erb" x="${p.x}" y="${p.y}" width="${W}" height="${p.h}" rx="6"/><path class="erh" d="M${p.x} ${p.y + HH}V${p.y + 6}a6 6 0 0 1 6-6h${W - 12}a6 6 0 0 1 6 6V${p.y + HH}z"/>`;
    svg += `<text class="ert" x="${p.x + 10}" y="${p.y + 19}">${esc(T[t].name)}</text>`;
    T[t].cols.forEach((c, i) => {
      const ty = p.y + HH + i * RH + 14;
      svg += `<text class="erc" x="${p.x + 10}" y="${ty}">${esc(c.n)}</text><text class="erk" x="${p.x + W - 10}" y="${ty}" text-anchor="end">${esc(c.t.toLowerCase())}</text>`;
      if (c.pk) svg += `<text class="erpk" x="${p.x + W - 10 - Math.max(c.t.length, 1) * 6.6 - 8}" y="${ty}" text-anchor="end">PK</text>`;
    });
  });
  body.innerHTML = svg + "</svg>";
  $("erNote").textContent = E.length ? "N → 1 : many rows on the N side point to one row on the 1 side" : "No relationships found between these tables";
  $("erModal").hidden = false;
}
function closeER() { const m = $("erModal"); if (m) m.hidden = true; }
