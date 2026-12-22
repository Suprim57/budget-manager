const $ = id => document.getElementById(id);
const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const make = (tag, text = "", cls = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
};
const button = (text, onClick) => {
  const b = make("button", text, "small");
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
};
const bar = (percent, state = "") => {
  const track = make("div", "", "track"), fill = make("div", "", "fill " + state);
  fill.style.width = Math.min(100, percent) + "%";
  track.append(fill);
  return track;
};
const level = (value, max) => !max ? "" : value > max ? "red" : value >= max * 0.8 ? "amber" : "";

const categories = {
  expense: ["Food", "Bills", "Fun", "Other"],
  income: ["Salary", "Gift", "Other"]
};
const today = new Date().toLocaleDateString("en-CA");
let month = today.slice(0, 7);
let transactions = load("transactions", []);
for (const t of transactions) t.date ||= today;
let limits = load("limits", { Food: 200, Bills: 500, Fun: 100, Other: 100 });
let cap = load("cap", 0);
let goals = load("goals", []);
let recurring = load("recurring", []);
let editing = null;

function addMonths(ym, step) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1 + step, 1).toLocaleDateString("en-CA").slice(0, 7);
}
const monthName = (ym, style = "long") => new Date(ym + "-01T00:00")
  .toLocaleDateString("en-GB", style === "long" ? { month: "long", year: "numeric" } : { month: "short" });

// Add any repeating entries that are now due
function addRecurring() {
  for (const r of recurring) {
    let next = addMonths(r.last, 1);
    while (next <= today.slice(0, 7)) {
      const days = new Date(+next.slice(0, 4), +next.slice(5), 0).getDate();
      const date = `${next}-${String(Math.min(r.day, days)).padStart(2, "0")}`;
      if (date > today) break;
      transactions.push({ date, desc: r.desc, amount: r.amount, type: r.type, category: r.category });
      r.last = next;
      next = addMonths(next, 1);
    }
  }
  store("recurring", recurring);
}

// Countries and money
const countries = {
  GB: ["🇬🇧 United Kingdom", "en-GB", "GBP"], US: ["🇺🇸 United States", "en-US", "USD"],
  IN: ["🇮🇳 India", "en-IN", "INR"], JP: ["🇯🇵 Japan", "ja-JP", "JPY"],
  FR: ["🇫🇷 France", "fr-FR", "EUR"], NP: ["🇳🇵 Nepal", "en-NP", "NPR"],
  AU: ["🇦🇺 Australia", "en-AU", "AUD"], NZ: ["🇳🇿 New Zealand", "en-NZ", "NZD"],
  KR: ["🇰🇷 South Korea", "ko-KR", "KRW"]
};
for (const [code, c] of Object.entries(countries)) {
  $("country").add(new Option(c[0], code));
  $("fxFrom").add(new Option(c[2]));
  $("fxTo").add(new Option(c[2]));
}
$("country").value = localStorage.getItem("country") || "GB";
const formatter = () => {
  const [, locale, currency] = countries[$("country").value];
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" });
};
const money = n => formatter().format(n);

function fillCategories() {
  $("category").replaceChildren(...categories[$("type").value].map(n => new Option(n)));
}

function resetForm() {
  editing = null;
  $("form").reset();
  $("date").value = today;
  $("repeat").disabled = false;
  $("save").textContent = "Add";
  $("cancel").hidden = true;
  fillCategories();
}

function startEdit(t) {
  editing = t;
  $("desc").value = t.desc;
  $("amount").value = t.amount;
  $("type").value = t.type;
  fillCategories();
  $("category").value = t.category || "Other";
  $("date").value = t.date;
  $("repeat").value = "";
  $("repeat").disabled = true;
  $("save").textContent = "Save changes";
  $("cancel").hidden = false;
  $("form").scrollIntoView({ behavior: "smooth" });
}

$("form").addEventListener("submit", e => {
  e.preventDefault();
  const t = {
    date: $("date").value, desc: $("desc").value, amount: Number($("amount").value),
    type: $("type").value, category: $("category").value
  };
  if (editing) Object.assign(editing, t);
  else {
    transactions.push(t);
    if ($("repeat").value) {
      recurring.push({ ...t, day: +t.date.slice(8), last: t.date.slice(0, 7) });
      addRecurring();
    }
  }
  month = t.date.slice(0, 7);
  resetForm();
  render();
});

function render() {
  store("transactions", transactions);
  store("recurring", recurring);
  store("goals", goals);
  store("limits", limits);
  store("cap", cap);

  const shown = transactions.filter(t => t.date.startsWith(month));
  let income = 0, spent = 0;
  const by = {};
  for (const t of shown) {
    if (t.type === "income") income += t.amount;
    else {
      spent += t.amount;
      const name = t.category || "Other";
      by[name] = (by[name] || 0) + t.amount;
    }
  }
  const sorted = Object.entries(by).sort((a, b) => b[1] - a[1]);

  $("month").textContent = monthName(month);
  $("balance").textContent = money(income - spent);
  for (const el of document.querySelectorAll(".symbol"))
    el.textContent = formatter().formatToParts(0).find(p => p.type === "currency").value;

  // Cap and category limits, amber from 80%
  $("cap").value = cap || "";
  const capState = level(spent, cap);
  $("capStatus").className = capState + "-text";
  $("capStatus").replaceChildren(!cap ? "No cap set" : spent > cap
    ? `${money(spent - cap)} over your cap` : `${money(cap - spent)} left of your cap`);
  if (cap) $("capStatus").append(bar(spent / cap * 100, capState));

  $("limits").replaceChildren(...Object.keys(limits).map(name => {
    const used = by[name] || 0, state = level(used, limits[name]);
    const item = make("li"), info = make("div", "", "grow");
    info.append(make("span", `${name}: ${money(used)} spent`, state + "-text"),
      bar(limits[name] ? used / limits[name] * 100 : 0, state));
    const input = make("input", "", "narrow");
    input.type = "number";
    input.min = 0;
    input.value = limits[name];
    input.setAttribute("aria-label", name + " limit");
    input.addEventListener("change", () => { limits[name] = Number(input.value); render(); });
    item.append(info, input);
    return item;
  }));

  $("summary").replaceChildren(...[["Income", income], ["Spent", spent], ["Left", income - spent]]
    .map(([label, value]) => {
      const card = make("div", label, "panel");
      card.append(make("strong", money(value)));
      return card;
    }));

  $("chart").replaceChildren(...sorted.map(([name, value]) => {
    const row = make("div", "", "bar-row");
    row.append(make("span", `${name}: ${money(value)}`), bar(value / sorted[0][1] * 100));
    return row;
  }));
  if (!sorted.length) $("chart").textContent = "No spending this month yet.";

  // Trend: six months ending with the month on screen
  const months = [-5, -4, -3, -2, -1, 0].map(n => addMonths(month, n));
  const totals = months.map(m => transactions
    .filter(t => t.type === "expense" && t.date.startsWith(m))
    .reduce((sum, t) => sum + t.amount, 0));
  const max = Math.max(...totals, 1);
  $("trend").replaceChildren(...months.map((m, i) => {
    const col = make("div", "", "col"), column = make("i");
    column.style.height = totals[i] / max * 7 + "rem";
    col.title = money(totals[i]);
    col.append(make("small", money(totals[i])), column, make("small", monthName(m, "short")));
    return col;
  }));

  const tips = [];
  if (sorted.length) tips.push(`You spend the most on ${sorted[0][0]}: ${money(sorted[0][1])} (${Math.round(sorted[0][1] / spent * 100)}% of spending).`);
  for (const [name, value] of sorted) {
    const state = level(value, limits[name]);
    if (state === "red") tips.push(`${name} is ${money(value - limits[name])} over its limit.`);
    if (state === "amber") tips.push(`${name} has reached ${Math.round(value / limits[name] * 100)}% of its limit.`);
  }
  if (income) tips.push(spent > income ? "You've spent more than your income this month."
    : `You've kept ${Math.round((income - spent) / income * 100)}% of your income.`);
  if (cap && spent < cap && month === today.slice(0, 7)) {
    const [y, m, d] = today.split("-").map(Number);
    tips.push(`To stay within your cap, spend up to ${money((cap - spent) / (new Date(y, m, 0).getDate() - d + 1))} a day.`);
  }
  if (!tips.length) tips.push("Add some transactions to see your guide.");
  $("guide").replaceChildren(...tips.map(t => make("li", t)));

  $("goals").replaceChildren(...goals.map(g => {
    const item = make("li"), info = make("div", "", "grow");
    info.append(make("span", `${g.name}: ${money(g.saved)} of ${money(g.target)} (${Math.round(g.saved / g.target * 100)}%)`),
      bar(g.saved / g.target * 100));
    const input = make("input", "", "narrow");
    input.type = "number";
    input.step = "0.01";
    input.placeholder = "Add";
    input.setAttribute("aria-label", "Add money to " + g.name);
    input.addEventListener("change", () => { g.saved = Math.max(0, g.saved + Number(input.value)); render(); });
    item.append(info, input, button("✕", () => {
      if (confirm(`Delete the goal "${g.name}"?`)) { goals.splice(goals.indexOf(g), 1); render(); }
    }));
    return item;
  }));

  $("recurring").replaceChildren(...recurring.map(r => {
    const item = make("li", `${r.desc}: ${money(r.amount)} on day ${r.day}`);
    item.append(button("Stop", () => { recurring.splice(recurring.indexOf(r), 1); render(); }));
    return item;
  }));

  renderList();
}

function renderList() {
  const words = $("search").value.toLowerCase();
  const found = transactions.filter(t => t.date.startsWith(month) &&
    `${t.desc} ${t.category}`.toLowerCase().includes(words));
  $("list").replaceChildren(...found.map(t => {
    const sign = t.type === "income" ? "+" : "-";
    const item = make("li");
    item.append(make("span", `${t.desc}: ${sign}${money(t.amount)}`, "grow"),
      button("Edit", () => startEdit(t)),
      button("Delete", () => {
        transactions.splice(transactions.indexOf(t), 1);
        if (editing === t) resetForm();
        render();
      }));
    return item;
  }));
  if (!found.length) $("list").append(make("li", "Nothing to show."));
}

$("goalForm").addEventListener("submit", e => {
  e.preventDefault();
  goals.push({ name: $("goalName").value, target: Number($("goalTarget").value), saved: 0 });
  $("goalForm").reset();
  render();
});

// Backup and restore
$("export").addEventListener("click", () => {
  const link = document.createElement("a");
  const data = JSON.stringify({ transactions, limits, cap, goals, recurring }, null, 2);
  link.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  link.download = `budget-backup-${today}.json`;
  link.click();
});

$("import").addEventListener("change", async () => {
  try {
    const data = JSON.parse(await $("import").files[0].text());
    const valid = data.transactions.every(t => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && Number.isFinite(t.amount));
    if (!valid) throw new Error();
    if (confirm("Replace your current data with this backup?")) {
      transactions = data.transactions;
      limits = data.limits || limits;
      cap = data.cap || 0;
      goals = data.goals || [];
      recurring = data.recurring || [];
      resetForm();
      render();
    }
  } catch {
    alert("That file isn't a budget backup.");
  }
  $("import").value = "";
});

// Currency rates (all worked out from GBP)
let fx = load("fx", null);
function showRates() {
  if (!fx) return;
  const from = $("fxFrom").value, to = $("fxTo").value;
  const convert = (n, a, b) => n / fx.rates[a] * fx.rates[b];
  const show = (n, c) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 }) + " " + c;
  const amount = Number($("fxAmount").value);
  $("fxResult").textContent = `${show(amount, from)} = ${show(convert(amount, from, to), to)}`;
  $("fxTable").replaceChildren(...Object.values(countries).map(c => c[2]).filter(c => c !== from)
    .map(c => make("li", `1 ${from} = ${show(convert(1, from, c), c)}`)));
  $("fxNote").textContent = "Rates updated " + new Date(fx.time * 1000).toLocaleDateString("en-GB");
}
$("fxFrom").value = "GBP";
$("fxTo").value = "NPR";
for (const id of ["fxAmount", "fxFrom", "fxTo"]) $(id).addEventListener("input", showRates);

async function getRates() {
  showRates(); // saved rates first
  try {
    const data = await (await fetch("https://open.er-api.com/v6/latest/GBP")).json();
    if (data.result !== "success") throw new Error();
    fx = { rates: data.rates, time: data.time_last_update_unix };
    store("fx", fx);
    showRates();
  } catch {
    if (!fx) $("fxNote").textContent = "Couldn't load rates. Check your internet connection.";
  }
}

// Themes
const themes = { light: "☀️", dark: "🌙", galaxy: "🌌" };
const order = Object.keys(themes);
let theme = localStorage.getItem("theme");
if (!order.includes(theme)) theme = "light";
function setTheme(name) {
  theme = name;
  document.documentElement.classList.toggle("dark", name !== "light");
  document.documentElement.classList.toggle("galaxy", name === "galaxy");
  $("theme").textContent = themes[name];
  $("theme").title = `${name} mode (click to change)`;
  $("theme").setAttribute("aria-label", $("theme").title);
  localStorage.setItem("theme", name);
}

$("theme").addEventListener("click", () => setTheme(order[(order.indexOf(theme) + 1) % order.length]));
$("type").addEventListener("change", fillCategories);
$("cancel").addEventListener("click", resetForm);
$("search").addEventListener("input", renderList);
$("cap").addEventListener("change", () => { cap = Number($("cap").value); render(); });
$("country").addEventListener("change", () => { localStorage.setItem("country", $("country").value); render(); });
$("prev").addEventListener("click", () => { month = addMonths(month, -1); render(); });
$("next").addEventListener("click", () => { month = addMonths(month, 1); render(); });

// Start the app
addRecurring();
resetForm();
setTheme(theme);
render();
getRates();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js");
}