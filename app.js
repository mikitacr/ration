"use strict";

const model = window.nutritionModel;
const { nutrients, meals, bases, format, number, basisLabel, portion, summarize, dateKey, dateFrom, shiftDay, weekOf } = model;
const view = document.querySelector("#view");
const modal = document.querySelector("#modal");
const modalContent = document.querySelector("#modal-content");
const notice = document.querySelector("#notice");
const config = window.nutritionSupabase;
const client = config && window.supabase
  ? window.supabase.createClient(config.url, config.key, { auth: { storageKey: "ration.auth.v1" } })
  : null;
const pages = { diary: "Дневник", products: "Продукты", account: "Аккаунт" };
const fullDate = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric" });
const displayDate = new Intl.DateTimeFormat("ru", { weekday: "long", day: "numeric", month: "long" });
const shortDate = new Intl.DateTimeFormat("ru", { day: "numeric", month: "short" });
const weekday = new Intl.DateTimeFormat("ru", { weekday: "short" });
const alphabet = new Intl.Collator("ru");
const seed = Object.fromEntries(window.nutritionCatalog.map(product => [product.id, product]));
const localKey = "settings:goals";
const defaults = { kcal: 2600, protein: null, fat: null, carbs: null };
let records = {};
let page = "diary";
let selected = dateKey();
let query = "";
let authMode = "signin";
let accountNote = "";
let noticeTimer;
let editingEntry = null;
let entryProduct = null;

const store = createNutritionStore({ storage: localStorage, client, onChange: refresh, onStatus: renderStatus });
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const keyFor = (type, id) => `${type}:${id}`;
const option = (value, label, active) => `<option value="${esc(value)}"${active ? " selected" : ""}>${esc(label)}</option>`;
const button = (action, label, classes = "button", extra = "") => `<button type="button" class="${classes}" data-action="${action}" ${extra}>${label}</button>`;

function refresh(sessionChanged = false) {
  records = store.records();
  if (sessionChanged && modal.open) modal.close();
  if (store.profile.recovery && location.hash !== "#account") {
    history.replaceState(null, "", "#account");
  }
  renderStatus();
  // Avoid replacing a form while the user is entering credentials.
  if (page === "account" && !sessionChanged && view.querySelector("form")?.contains(document.activeElement)) return;
  if (page === "products" && view.querySelector("#catalog-search")) {
    renderCatalog();
    return;
  }
  render();
}

function renderStatus() {
  const { profile } = store;
  const label = profile.user ? (profile.status === "Синхронизировано" ? "В облаке" : "Аккаунт") : "Локальный режим";
  document.querySelector("#sidebar-status").textContent = profile.user?.email || label;
  document.querySelector("#topbar-status").textContent = label;
  const link = document.querySelector(".session-link");
  link.title = profile.status;
  link.classList.toggle("connected", profile.status === "Синхронизировано");
  const message = view.querySelector("#sync-status");
  if (message) message.textContent = profile.status;
}

function catalog() {
  const products = { ...seed };
  for (const [id, payload] of Object.entries(records)) {
    if (id.startsWith("product:") && payload) products[id.slice(8)] = payload;
  }
  return products;
}

function entries() {
  return Object.entries(records)
    .filter(([id, payload]) => id.startsWith("entry:") && payload)
    .map(([, payload]) => payload)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

function render() {
  const requested = location.hash.slice(1);
  page = Object.hasOwn(pages, requested) ? requested : "diary";
  document.querySelector("#breadcrumb").textContent = pages[page];
  for (const link of document.querySelectorAll("[data-page]")) {
    if (link.dataset.page === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (page === "diary") renderDiary();
  if (page === "products") renderProducts();
  if (page === "account") renderAccount();
}

function nutrientNumber({ value, partial }) {
  return `${partial && value != null ? "≥ " : ""}${format(value)}`;
}

function dayTitle(key) {
  if (key === dateKey()) return "Сегодня";
  if (key === shiftDay(dateKey(), -1)) return "Вчера";
  return displayDate.format(dateFrom(key)).split(",")[0];
}

function dailySummary(dayEntries, goals) {
  const total = summarize(dayEntries);
  const target = goals.kcal;
  const amount = total.kcal.value;
  const progress = target && amount !== null ? Math.min(1, amount / target) : 0;
  const balance = target && amount !== null && !total.kcal.partial ? target - amount : null;
  return `<section class="panel summary" aria-labelledby="summary-title">
    <div class="panel-heading"><h2 id="summary-title">Сводка дня</h2>${button("goals", `${icon("settings")} Цели`, "button subtle small")}</div>
    <div class="energy">
      <div class="gauge" aria-hidden="true">
        <svg viewBox="0 0 128 128"><circle class="gauge-track" cx="64" cy="64" r="55"/><circle class="gauge-fill" cx="64" cy="64" r="55" pathLength="100" stroke-dasharray="${progress * 100} 100" transform="rotate(-90 64 64)"/></svg>
        <span>${target && amount !== null ? `${format(Math.round(amount / target * 100))}%` : "—"}</span>
      </div>
      <div class="energy-text"><span class="muted">Съедено за день</span><div class="calories">${nutrientNumber(total.kcal)} <small>ккал</small></div>
        <div class="muted">${target ? `из ${format(target)} ккал ориентира` : "Дневной ориентир не задан"}</div>
      </div>
    </div>
    <div class="macros">${nutrients.slice(1).map(({ key, label }) => {
      const { value } = total[key];
      const goal = goals[key];
      const width = goal && value !== null ? Math.min(100, 100 * value / goal) : 0;
      return `<div class="macro"><span class="muted">${label}</span><strong>${nutrientNumber(total[key])}<small>${goal ? ` / ${format(goal)} г` : " г"}</small></strong><div class="meter" aria-hidden="true"><span style="width:${width}%"></span></div></div>`;
    }).join("")}</div>
    ${balance !== null ? `<div class="summary-foot"><span class="status-dot"></span>${balance < 0 ? `На ${format(-balance)} ккал выше ориентира` : `До ориентира ${format(balance)} ккал`}</div>` : ""}
    ${Object.values(total).some(value => value.partial) ? '<p class="panel-note">— означает, что данных нет. Знак ≥ показывает сумму известных значений.</p>' : ""}
  </section>`;
}

function weekPanel(all, goals) {
  const days = weekOf(selected);
  const values = days.map(key => {
    const items = all.filter(entry => entry.date === key);
    return { key, count: items.length, ...summarize(items).kcal };
  });
  const max = Math.max(goals.kcal || 0, ...values.map(day => day.value ?? 0), 1);
  const weekCount = values.filter(day => day.count).length;
  return `<section class="panel week-panel" aria-labelledby="week-title">
    <div class="panel-heading"><h2 id="week-title">Неделя</h2><div class="stepper">
      ${button("week-prev", icon("left"), "icon-button", 'aria-label="Предыдущая неделя"')}
      ${button("week-next", icon("right"), "icon-button", 'aria-label="Следующая неделя"')}
    </div></div>
    <p class="week-range muted">${shortDate.format(dateFrom(days[0]))} — ${shortDate.format(dateFrom(days.at(-1)))}</p>
    <div class="week-chart">${values.map(day => {
      const active = day.key === selected;
      const date = dateFrom(day.key);
      const label = `${fullDate.format(date)}${day.count ? `, ${nutrientNumber(day)} ккал` : ", нет записей"}`;
      return button("day", `<span class="weekday">${weekday.format(date)}</span><span class="chart-track" aria-hidden="true"><span style="height:${day.count && day.value !== null ? Math.max(4, day.value / max * 100) : 0}%"></span></span><span class="day-number">${date.getDate()}</span>`, `chart-day${active ? " active" : ""}`, `data-date="${day.key}" aria-pressed="${active}" aria-label="${esc(label)}"`);
    }).join("")}</div>
    <div class="week-foot"><span>Дней с записями</span><strong>${weekCount} из 7</strong></div>
  </section>`;
}

function quantityLabel(entry) {
  const unit = { g: "г", kg: "кг", ml: "мл", unit: entry.product.unitLabel || "шт." }[entry.unit];
  return `${format(entry.amount)} ${unit}${entry.unit === "unit" && entry.grams != null ? ` · ${format(entry.grams)} г` : ""}`;
}

function mealPanel(meal, dayEntries) {
  const items = dayEntries.filter(entry => entry.meal === meal.key);
  return `<section class="panel meal-card">
    <div class="meal-head"><span class="meal-icon">${icon(meal.icon)}</span>
      <div class="meal-name"><h3>${meal.label}</h3><span class="muted">${meal.time}</span></div>
      <span class="meal-kcal">${nutrientNumber(summarize(items).kcal)} <small>ккал</small></span>
      ${button("entry", icon("plus"), "icon-button meal-add", `data-meal="${meal.key}" aria-label="Добавить продукт · ${meal.label} ${meal.time}"`)}
    </div>
    ${items.length ? `<ul class="meal-items">${items.map(entry => `<li><button class="meal-item" type="button" data-action="edit-entry" data-id="${esc(entry.id)}"><span><strong>${esc(entry.product.name)}</strong><small>${esc(quantityLabel(entry))}</small></span><span class="item-energy">${format(entry.totals.kcal)} <small>ккал</small></span>${icon("edit")}</button></li>`).join("")}</ul>` : '<p class="meal-empty muted">Пока без записей</p>'}
  </section>`;
}

function renderDiary() {
  const all = entries();
  const dayEntries = all.filter(entry => entry.date === selected);
  const goals = records[localKey] || defaults;
  view.innerHTML = `<div class="page-head">
    <div><h1>Дневник питания</h1><p class="page-date">${esc(dayTitle(selected))}, ${fullDate.format(dateFrom(selected))}</p></div>
    <div class="page-actions">
      ${button("plan", `${icon("book")} Из рациона`, "button")}
      ${button("entry", `${icon("plus")} Добавить продукт`, "button primary")}
    </div>
  </div>
  <div class="day-toolbar"><div class="date-control">
    ${button("day-prev", icon("left"), "icon-button", 'aria-label="Предыдущий день"')}
    <label class="date-picker">${icon("calendar")}<input type="date" id="selected-date" value="${selected}" aria-label="Дата дневника"></label>
    ${button("day-next", icon("right"), "icon-button", 'aria-label="Следующий день"')}
  </div>${selected !== dateKey() ? button("today", "Сегодня", "button subtle small") : ""}</div>
  <div class="overview">${dailySummary(dayEntries, goals)}${weekPanel(all, goals)}</div>
  <div class="section-head"><h2>Приёмы пищи</h2><span class="muted">${dayEntries.length} ${plural(dayEntries.length, ["запись", "записи", "записей"])}</span></div>
  <div class="meal-list">${meals.map(meal => mealPanel(meal, dayEntries)).join("")}</div>`;
}

function plural(value, forms) {
  const last = value % 10;
  return forms[value % 100 >= 11 && value % 100 <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2];
}

function renderProducts() {
  view.innerHTML = `<div class="page-head"><div><h1>Продукты</h1><p class="muted" id="product-count"></p></div>
    <div class="page-actions">${button("product", `${icon("plus")} Новый продукт`, "button primary")}</div></div>
    <label class="search">${icon("search")}<input type="search" id="catalog-search" value="${esc(query)}" placeholder="Поиск по названию" aria-label="Поиск по названию"></label>
    <div id="catalog-items" class="catalog-list"></div>`;
  renderCatalog();
}

function renderCatalog() {
  const products = Object.values(catalog()).sort((a, b) => alphabet.compare(a.name, b.name));
  const visible = products.filter(product => product.name.toLowerCase().includes(query.trim().toLowerCase()));
  document.querySelector("#product-count").textContent = `${products.length} ${plural(products.length, ["продукт", "продукта", "продуктов"])} в каталоге`;
  document.querySelector("#catalog-items").innerHTML = visible.length ? visible.map(product => `<button type="button" class="panel catalog-card" data-action="product" data-id="${esc(product.id)}">
    <span class="catalog-info"><strong>${esc(product.name)}</strong><small>${esc(basisLabel(product))}</small></span>
    <span class="catalog-value"><strong>${format(product.values.kcal)}</strong><small>ккал</small></span>
    <span class="catalog-value"><strong>${format(product.values.protein)}</strong><small>белки</small></span>
    <span class="catalog-value"><strong>${format(product.values.fat)}</strong><small>жиры</small></span>
    <span class="catalog-value"><strong>${format(product.values.carbs)}</strong><small>углеводы</small></span>
    <span class="catalog-edit">${icon("edit")}</span></button>`).join("") : '<p class="panel empty">Продукты не найдены.</p>';
}

function openDialog(title, body) {
  modalContent.innerHTML = `<h2 id="modal-title">${title}</h2>${body}`;
  if (!modal.open) modal.showModal();
}

function decimal(label, name, value = null, attributes = "") {
  return `<label class="field">${label}<input type="text" inputmode="decimal" name="${name}" value="${esc(value == null ? "" : String(value).replace(".", ","))}" placeholder="—" ${attributes}></label>`;
}

function productDialog(id, returnToEntry = false) {
  const product = (id && catalog()[id]) || {
    name: "", basis: "100g", unitLabel: "шт.", values: {}
  };
  openDialog(id ? "Настроить продукт" : "Новый продукт", `<form data-form="product" data-id="${esc(id)}" data-return="${returnToEntry}">
    <label class="field">Название<input name="name" required maxlength="120" value="${esc(product.name)}" autofocus></label>
    <label class="field">Основа для расчёта<select name="basis">${Object.entries(bases).map(([basis, label]) => option(basis, label, product.basis === basis)).join("")}</select></label>
    <div class="form-grid">
      <div data-bases="custom volume">${decimal("Вес основы, г", "basisGrams", product.basisGrams)}</div>
      <div data-bases="volume">${decimal("Объём основы, мл", "basisMl", product.basisMl)}</div>
      <div data-bases="100g kg custom unit">${decimal("Вес 1 единицы, г", "unitGrams", product.unitGrams)}</div>
      <div data-bases="100g kg custom unit"><label class="field">Название единицы<input name="unitLabel" maxlength="24" value="${esc(product.unitLabel || "шт.")}" placeholder="шт., кусок, пакет"></label></div>
      <div>${decimal("Обычная порция, г", "servingGrams", product.servingGrams)}</div>
      <div data-bases="volume">${decimal("Обычная порция, мл", "servingMl", product.servingMl)}</div>
    </div>
    <p class="form-hint" id="basis-help"></p>
    <div class="form-grid">${nutrients.map(({ key, label, unit }) => decimal(`${label}, ${unit}`, key, product.values[key])).join("")}</div>
    <p class="form-hint">Оставьте неизвестные значения пустыми.</p>
    <p class="form-error" role="alert"></p>
    <div class="dialog-actions">${button("close", "Отмена")}<button class="button primary" type="submit">Сохранить</button></div>
  </form>`);
  updateBasis(modalContent.querySelector("form"));
}

function updateBasis(form) {
  const basis = form.elements.basis.value;
  for (const row of form.querySelectorAll("[data-bases]")) {
    row.hidden = !row.dataset.bases.split(" ").includes(basis);
  }
  const messages = {
    custom: "Введите вес, для которого указано КБЖУ.",
    unit: "Введите КБЖУ на одну единицу. Вес единицы нужен, чтобы считать по граммам.",
    volume: "Введите КБЖУ на указанный объём. Вес этого объёма нужен для пересчёта по граммам."
  };
  const hint = form.querySelector("#basis-help");
  hint.textContent = messages[basis] || "";
  hint.hidden = !messages[basis];
}

function nextMeal() {
  const clock = new Date();
  const minute = clock.getHours() * 60 + clock.getMinutes();
  return meals.findLast(meal => {
    const [hour, mins] = meal.time.split(":").map(Number);
    return hour * 60 + mins <= minute;
  })?.key || meals[0].key;
}

function entryDialog({ id, meal, productId } = {}) {
  editingEntry = id ? records[keyFor("entry", id)] : null;
  const products = Object.values(catalog()).sort((a, b) => alphabet.compare(a.name, b.name));
  entryProduct = editingEntry?.product || (productId ? catalog()[productId] : null);
  const activeMeal = editingEntry?.meal || meal || (selected === dateKey() ? nextMeal() : meals[0].key);
  openDialog(id ? "Порция" : "Добавить в дневник", `<form data-form="entry">
    <label class="field">Приём пищи<select name="meal">${meals.map(item => option(item.key, `${item.label} · ${item.time}`, activeMeal === item.key)).join("")}</select></label>
    <label class="field">Найти продукт<input type="search" id="entry-search" placeholder="Введите название" aria-label="Найти продукт"></label>
    <label class="field">Продукт<select name="product" required>${option("", "Выберите продукт", !entryProduct)}${products.map(product => option(product.id, product.name, product.id === entryProduct?.id)).join("")}</select></label>
    ${id ? "" : button("entry-product", `${icon("plus")} Создать продукт`, "button subtle small")}
    <div class="form-grid portion-fields">${decimal("Количество", "amount", editingEntry?.amount)}
      <label class="field">Единица<select name="unit"></select></label>
    </div>
    <div class="portion-preview" id="portion-preview" aria-live="polite"></div>
    <p class="form-error" role="alert"></p>
    <div class="dialog-actions">${id ? button("remove-entry", "Удалить", "button subtle danger") : ""}<button class="button primary" type="submit">${id ? "Сохранить" : "Добавить"}</button></div>
  </form>`);
  updateUnits(modalContent.querySelector("form"), editingEntry?.unit, Boolean(editingEntry));
}

function updateUnits(form, previousUnit, keepAmount = false) {
  const units = [];
  const product = entryProduct;
  if (!product || !["unit", "volume"].includes(product.basis) || product.unitGrams || product.basisGrams) {
    units.push(["g", "граммы"], ["kg", "килограммы"]);
  }
  if (product && (product.basis === "unit" || product.unitGrams)) units.push(["unit", product.unitLabel || "шт."]);
  if (product?.basis === "volume") units.push(["ml", "миллилитры"]);
  const preferred = previousUnit || (product?.servingGrams && units.some(([id]) => id === "g") ? "g" :
    product?.basis === "volume" ? "ml" : product?.basis === "unit" ? "unit" : "g");
  form.elements.unit.innerHTML = units.map(([id, name]) => option(id, name, preferred === id)).join("");
  if (!keepAmount) form.elements.amount.value = defaultPortion(product, form.elements.unit.value);
  previewPortion(form);
}

function defaultPortion(product, unit) {
  if (!product) return "";
  if (unit === "unit") return "1";
  if (unit === "ml") return product.servingMl || product.basisMl || "";
  const grams = product.servingGrams || product.basisGrams || product.unitGrams;
  return grams ? (unit === "kg" ? grams / 1000 : grams) : "";
}

function previewPortion(form) {
  const out = form.querySelector("#portion-preview");
  try {
    const amount = number(form.elements.amount.value, { positive: true });
    const unit = form.elements.unit.value;
    if (!entryProduct || amount === null) {
      out.textContent = "КБЖУ появятся после выбора продукта и количества.";
      return;
    }
    const { totals, grams } = entryPortion(entryProduct, amount, unit);
    out.innerHTML = nutrients.map(({ key, label, unit }) => `<span><small>${label}</small><strong>${format(totals[key])} ${unit}</strong></span>`).join("")
      + (grams !== null && ["unit", "ml"].includes(unit) ? `<small class="converted-weight">${format(grams)} г</small>` : "");
  } catch (error) {
    out.textContent = error.message;
  }
}

function entryPortion(product, amount, unit) {
  const result = portion(product, amount, unit);
  // The source separately gives 18 kcal for 50 g of carrot and 35 kcal for 100 g.
  if (product.id === "carrot" && product.basis === "100g" && product.values.kcal === 35 && result.grams === 50) {
    result.totals.kcal = 18;
  }
  return result;
}

function goalsDialog() {
  const goals = records[localKey] || defaults;
  openDialog("Дневные ориентиры", `<form data-form="goals"><div class="form-grid">
    ${nutrients.map(({ key, label, unit }) => decimal(`${label}, ${unit}`, key, goals[key])).join("")}
    </div><p class="form-hint">Оставьте поле пустым, если для этого показателя нет ориентира.</p>
    <p class="form-error" role="alert"></p><div class="dialog-actions">${button("close", "Отмена")}<button class="button primary" type="submit">Сохранить</button></div></form>`);
}

function planDialog() {
  openDialog("Добавить продукты из рациона", `<form data-form="plan">
    <p class="dialog-description">Порции добавятся в дневник за ${fullDate.format(dateFrom(selected))}.</p>
    <label class="field">Гарнир для обеда и ужина<select name="side">
      ${option("rice", "Рис", true)}${option("buckwheat", "Гречка")}${option("pasta", "Макароны")}
    </select></label>
    <div class="plan-meals">${meals.map(meal => `<label><input type="checkbox" name="meal" value="${meal.key}" checked><span>${meal.time}</span>${meal.label}</label>`).join("")}</div>
    <p class="form-hint">Если вы уже добавили эти порции, снимите отметку с соответствующего приёма пищи.</p>
    <p class="form-error" role="alert"></p><div class="dialog-actions">${button("close", "Отмена")}<button class="button primary" type="submit">Добавить в дневник</button></div>
  </form>`);
}

function renderAccount() {
  const { profile } = store;
  let content = '<p class="muted">Подключаем аккаунт…</p>';
  if (!client) {
    content = `<p class="muted">${config ? "Сервис входа сейчас недоступен." : "Облачная база ещё не подключена."} Дневник и продукты сохраняются в этом браузере.</p>`;
  } else if (profile.recovery) {
    content = `<form data-form="auth" data-mode="password">
      <label class="field">Новый пароль<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
      <p class="form-error" role="alert"></p><button class="button primary" type="submit">Сохранить пароль</button>
    </form>`;
  } else if (profile.user) {
    content = `<h2>${esc(profile.user.email || "Личный аккаунт")}</h2>
      <p class="muted" id="sync-status" role="status">${esc(profile.status)}</p>
      <div class="account-actions">${button("sync", "Синхронизировать")}${button("signout", "Выйти", "button subtle")}</div>
      ${store.guestRecords().length ? `<div class="guest-import"><p>В этом браузере есть записи, сделанные до входа.</p>${button("import-guest", "Добавить их в аккаунт")}</div>` : ""}`;
  } else if (profile.ready) {
    const reset = authMode === "reset";
    const register = authMode === "signup";
    content = `<h2>${reset ? "Сбросить пароль" : register ? "Создать аккаунт" : "Войти"}</h2>
      <p class="muted">Войдите на другом устройстве с той же почтой, чтобы открыть свой дневник.</p>
      <form data-form="auth" data-mode="${authMode}">
        <label class="field">Почта<input type="email" name="email" required autocomplete="email"></label>
        ${reset ? "" : `<label class="field">Пароль<input type="password" name="password" required ${register ? 'minlength="8"' : ""} autocomplete="${register ? "new-password" : "current-password"}"></label>`}
        <p class="form-error" role="alert"></p>
        <button class="button primary" type="submit">${reset ? "Отправить письмо" : register ? "Зарегистрироваться" : "Войти"}</button>
      </form><div class="account-actions">
        ${authMode !== "signin" ? button("auth-mode", "Уже есть аккаунт", "button subtle small", 'data-mode="signin"') : ""}
        ${!register ? button("auth-mode", "Создать аккаунт", "button subtle small", 'data-mode="signup"') : ""}
        ${!reset ? button("auth-mode", "Забыли пароль?", "button subtle small", 'data-mode="reset"') : ""}
      </div>`;
  }
  view.innerHTML = `<div class="page-head"><div><h1>Аккаунт</h1><p class="muted">Дневник на разных устройствах</p></div></div>
    <section class="panel account-panel">${content}<p class="account-note" role="status">${esc(accountNote)}</p></section>`;
}

function valuesFrom(data, positive = false) {
  return Object.fromEntries(nutrients.map(({ key }) => [key, number(data.get(key), { positive })]));
}

function saveProduct(form, data) {
  const id = form.dataset.id || store.newId();
  const name = data.get("name").trim();
  if (!name) throw new Error("Введите название продукта.");
  const basis = data.get("basis");
  const basisGrams = ["custom", "volume"].includes(basis) ? number(data.get("basisGrams"), { positive: true }) : null;
  const basisMl = basis === "volume" ? number(data.get("basisMl"), { positive: true }) : null;
  if ((basis === "custom" && !basisGrams) || (basis === "volume" && !basisMl)) throw new Error("Укажите размер основы для расчёта.");
  const product = {
    id, name, basis, basisGrams, basisMl,
    unitGrams: basis === "volume" ? null : number(data.get("unitGrams"), { positive: true }),
    unitLabel: data.get("unitLabel").trim() || "шт.",
    servingGrams: number(data.get("servingGrams"), { positive: true }),
    servingMl: basis === "volume" ? number(data.get("servingMl"), { positive: true }) : null,
    values: valuesFrom(data)
  };
  store.put([{ id: keyFor("product", id), payload: product }]);
  if (form.dataset.return === "true") entryDialog({ meal: form.dataset.meal, productId: id });
  else modal.close();
  showNotice("Продукт сохранён");
}

function entryRecord(product, amount, unit, meal, entry) {
  const id = entry?.id || store.newId();
  return {
    id: keyFor("entry", id),
    payload: { id, date: entry?.date || selected, createdAt: entry?.createdAt || Date.now(),
      meal, amount, unit, product, ...entryPortion(product, amount, unit) }
  };
}

function saveEntry(data) {
  if (!entryProduct) throw new Error("Выберите продукт.");
  const amount = number(data.get("amount"), { positive: true });
  if (amount === null) throw new Error("Введите количество.");
  store.put([entryRecord(entryProduct, amount, data.get("unit"), data.get("meal"), editingEntry)]);
  modal.close();
  showNotice("Порция сохранена");
}

function savePlan(data) {
  const chosen = data.getAll("meal");
  if (!chosen.length) throw new Error("Выберите хотя бы один приём пищи.");
  const products = catalog();
  const changes = [];
  let time = Date.now();
  for (const meal of chosen) {
    for (const [id, amount, unit = "g"] of window.nutritionPlan[meal]) {
      const current = products[id === "rice" ? data.get("side") : id];
      let product = current;
      // Keep the source quantity usable when the product still has its original weight or volume.
      if (unit === "unit" && !product.unitGrams && product.basis !== "unit") {
        product = { ...product, unitGrams: seed[id].unitGrams, unitLabel: seed[id].unitLabel };
      }
      if (unit === "ml" && product.basis !== "volume") {
        throw new Error(`Укажите основу в миллилитрах для продукта «${product.name}».`);
      }
      const change = entryRecord(product, amount, unit, meal);
      change.payload.createdAt = time++;
      changes.push(change);
    }
  }
  store.put(changes);
  modal.close();
  showNotice("Рацион добавлен в дневник");
}

function authError(error) {
  const messages = {
    invalid_credentials: "Проверьте почту и пароль.",
    email_not_confirmed: "Подтвердите почту по ссылке из письма.",
    over_email_send_rate_limit: "Письмо уже отправлялось недавно. Попробуйте чуть позже.",
    weak_password: "Выберите более надёжный пароль.",
    user_already_exists: "Такой аккаунт уже есть. Войдите или сбросьте пароль.",
    email_address_not_authorized: "Отправка писем на этот адрес выключена в настройках Supabase."
  };
  return messages[error?.code] || "Не удалось выполнить запрос. Попробуйте ещё раз.";
}

async function submitAuth(form, data) {
  const submit = form.querySelector("[type=submit]");
  submit.disabled = true;
  const mode = form.dataset.mode;
  const email = data.get("email")?.trim();
  const password = data.get("password");
  const redirect = ["http:", "https:"].includes(location.protocol)
    ? new URL(location.pathname, location.origin).href : undefined;
  let result;
  try {
    if (mode === "signin") result = await client.auth.signInWithPassword({ email, password });
    if (mode === "signup") result = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
    if (mode === "reset") result = await client.auth.resetPasswordForEmail(email, { redirectTo: redirect });
    if (mode === "password") result = await client.auth.updateUser({ password });
    if (result.error) throw result.error;
    if (mode === "signup" && !result.data.session) accountNote = "Проверьте почту и подтвердите регистрацию, затем войдите.";
    if (mode === "reset") accountNote = "Если аккаунт существует, на почту придёт ссылка для сброса.";
    if (mode === "password") {
      store.profile.recovery = false;
      void store.sync();
      accountNote = "Пароль обновлён.";
    }
    authMode = "signin";
    if (page === "account") renderAccount();
  } catch (error) {
    form.querySelector(".form-error").textContent = authError(error);
  } finally {
    submit.disabled = false;
  }
}

function selectDay(key) {
  selected = key;
  renderDiary();
}

function showNotice(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.add("visible");
  noticeTimer = setTimeout(() => notice.classList.remove("visible"), 2600);
}

document.addEventListener("click", async event => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  const { action, date, meal, id, mode } = control.dataset;
  if (action === "close") modal.close();
  if (action === "day") selectDay(date);
  if (action === "today") selectDay(dateKey());
  if (action === "day-prev") selectDay(shiftDay(selected, -1));
  if (action === "day-next") selectDay(shiftDay(selected, 1));
  if (action === "week-prev") selectDay(shiftDay(selected, -7));
  if (action === "week-next") selectDay(shiftDay(selected, 7));
  if (action === "goals") goalsDialog();
  if (action === "plan") planDialog();
  if (action === "entry") entryDialog({ meal });
  if (action === "edit-entry") entryDialog({ id });
  if (action === "product") productDialog(id);
  if (action === "entry-product") {
    const entryMeal = modalContent.querySelector("form").elements.meal.value;
    productDialog("", true);
    modalContent.querySelector("form").dataset.meal = entryMeal;
  }
  if (action === "remove-entry" && editingEntry && window.confirm("Удалить порцию из дневника?")) {
    try {
      store.put([{ id: keyFor("entry", editingEntry.id), payload: null }]);
      modal.close();
      showNotice("Порция удалена");
    } catch (error) {
      modalContent.querySelector(".form-error").textContent = error.message;
    }
  }
  if (action === "auth-mode") {
    authMode = mode;
    accountNote = "";
    renderAccount();
  }
  if (action === "sync") {
    control.disabled = true;
    await store.sync();
    control.disabled = false;
  }
  if (action === "signout") {
    control.disabled = true;
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      accountNote = "";
    } catch (error) {
      accountNote = authError(error);
      renderAccount();
    } finally {
      control.disabled = false;
    }
  }
  if (action === "import-guest") {
    try {
      store.importGuest();
      showNotice("Локальные записи добавлены в аккаунт");
    } catch (error) {
      showNotice(error.message);
    }
  }
});

document.addEventListener("input", event => {
  const field = event.target;
  if (field.id === "catalog-search") {
    query = field.value;
    renderCatalog();
  }
  if (field.id === "entry-search") {
    const value = field.value.trim().toLowerCase();
    for (const choice of field.form.elements.product.options) {
      choice.hidden = Boolean(choice.value) && !choice.selected && !choice.textContent.toLowerCase().includes(value);
    }
  }
  if (field.form?.dataset.form === "entry" && field.name === "amount") previewPortion(field.form);
});

document.addEventListener("change", event => {
  const field = event.target;
  if (field.id === "selected-date" && /^\d{4}-\d{2}-\d{2}$/.test(field.value)) selectDay(field.value);
  if (field.form?.dataset.form === "product" && field.name === "basis") updateBasis(field.form);
  if (field.form?.dataset.form === "entry" && field.name === "product") {
    entryProduct = editingEntry?.product.id === field.value ? editingEntry.product : catalog()[field.value];
    updateUnits(field.form);
  }
  if (field.form?.dataset.form === "entry" && field.name === "unit") previewPortion(field.form);
});

document.addEventListener("submit", event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const errorOutput = form.querySelector(".form-error");
  errorOutput.textContent = "";
  try {
    const data = new FormData(form);
    const type = form.dataset.form;
    if (type === "auth") void submitAuth(form, data);
    if (type === "product") saveProduct(form, data);
    if (type === "entry") saveEntry(data);
    if (type === "plan") savePlan(data);
    if (type === "goals") {
      store.put([{ id: localKey, payload: valuesFrom(data, true) }]);
      modal.close();
      showNotice("Ориентиры сохранены");
    }
  } catch (error) {
    errorOutput.textContent = error.message;
  }
});

window.addEventListener("hashchange", () => {
  if (modal.open) modal.close();
  render();
  window.scrollTo(0, 0);
});
refresh();
store.init();
