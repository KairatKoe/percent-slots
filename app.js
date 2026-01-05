// app.js
const STORAGE_KEY = "percent_slots_v2";

const OWNER_SLOT_ID = 7; // 0..6 работники, 7 хозяин

const DEFAULT_SLOTS = [
  { id:0, name:"Работник 1", pct:50 },
  { id:1, name:"Работник 2", pct:50 },
  { id:2, name:"Работник 3", pct:50 },
  { id:3, name:"Работник 4", pct:50 },
  { id:4, name:"Работник 5", pct:50 },
  { id:5, name:"Работник 6", pct:50 },
  { id:6, name:"Работник 7", pct:50 },
  { id:7, name:"Хозяин",     pct:0  },
];

const $ = (id) => document.getElementById(id);

function money(n){ if(!isFinite(n)) n=0; return Math.round(n*100)/100; }
function fmt(n){ return money(n).toLocaleString("ru-RU",{maximumFractionDigits:2}); }

function todayKey(d=new Date()){
  const y=d.getFullYear();
  const m=String(d.getMonth()+1).padStart(2,"0");
  const day=String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}
function monthKey(d=new Date()){
  const y=d.getFullYear();
  const m=String(d.getMonth()+1).padStart(2,"0");
  return `${y}-${m}`;
}
function nowStamp(d=new Date()){
  return d.toLocaleString("ru-RU");
}

function loadState(){
  const raw = localStorage.getItem(STORAGE_KEY);
  if(!raw){
    return {
      slots: DEFAULT_SLOTS.map(s=>({...s})),
      // ops: {at, dateKey, monthKey, slotId, slotName, pct, income, slotGet, ownerGet, note, deleted?}
      ops: [],
      // стек удалений (для "Вернуть")
      deletedStack: [],
    };
  }
  try {
    const st = JSON.parse(raw);

    // миграция на случай старой версии
    if(!Array.isArray(st.slots)) st.slots = DEFAULT_SLOTS.map(s=>({...s}));
    if(!Array.isArray(st.ops)) st.ops = [];
    if(!Array.isArray(st.deletedStack)) st.deletedStack = [];

    // гарантируем поля
    st.ops = st.ops.map(o => ({ deleted:false, ...o }));
    return st;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return loadState();
  }
}
function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

function getSlotById(id){ return state.slots.find(s=>s.id===id); }

function calcTotals(filterMonth=null){
  const bySlotAll = {};
  const bySlotMonth = {};
  let incomeAll=0, incomeMonth=0;
  let ownerAll=0, ownerMonth=0;

  for(const op of state.ops){
    if(op.deleted) continue;

    incomeAll += op.income || 0;
    bySlotAll[op.slotId] = (bySlotAll[op.slotId]||0) + (op.slotGet||0);
    ownerAll += op.ownerGet || 0;

    if(filterMonth && op.monthKey === filterMonth){
      incomeMonth += op.income || 0;
      bySlotMonth[op.slotId] = (bySlotMonth[op.slotId]||0) + (op.slotGet||0);
      ownerMonth += op.ownerGet || 0;
    }
  }

  return {
    incomeAll: money(incomeAll),
    bySlotAll,
    ownerAll: money(ownerAll),
    incomeMonth: money(incomeMonth),
    bySlotMonth,
    ownerMonth: money(ownerMonth),
  };
}

function ensureMonthPickerDefault(){
  if(!$("monthPicker").value){
    $("monthPicker").value = monthKey();
  }
}

function renderKPIs(){
  ensureMonthPickerDefault();
  const m = $("monthPicker").value || monthKey();
  const t = calcTotals(m);

  $("kpiAllIncome").textContent = fmt(t.incomeAll);
  $("kpiMonthIncome").textContent = fmt(t.incomeMonth);
  $("kpiOwnerAll").textContent = fmt(t.ownerAll);
  $("kpiOwnerMonth").textContent = fmt(t.ownerMonth);

  $("todayLine").textContent =
    `Дата на устройстве: ${todayKey()} (месяц: ${m}). Всё сохраняется в телефоне автоматически.`;

  // кнопка "Вернуть" активна, если есть что возвращать
  const canRedo = state.deletedStack && state.deletedStack.length > 0;
  $("btnRedoLast").disabled = !canRedo;
  $("btnRedoLast").style.opacity = canRedo ? "1" : "0.6";
}

function slotCardHTML(slot, totalsMonth, totalsAll){
  const mGet = totalsMonth.bySlotMonth[slot.id] || 0;
  const aGet = totalsAll.bySlotAll[slot.id] || 0;
  const isOwner = slot.id === OWNER_SLOT_ID;

  return `
    <div class="slot" data-slot="${slot.id}">
      <div class="slotHead">
        <div class="name">${escapeHtml(slot.name)}</div>
        <div class="pill"><span class="muted">%</span> <b>${isOwner ? "—" : escapeHtml(String(slot.pct))}</b></div>
      </div>
      <div class="muted" style="margin-top:6px;">
        За месяц: <b>${fmt(mGet)}</b> • За всё время: <b>${fmt(aGet)}</b>
      </div>
      ${isOwner ? `<div class="muted" style="margin-top:6px;">Хозяин получает остаток автоматически.</div>` : ``}
      <div class="actions">
        <button class="btn small" data-open>Открыть слот</button>
      </div>
    </div>
  `;
}

function renderSlots(){
  ensureMonthPickerDefault();
  const m = $("monthPicker").value || monthKey();
  const totalsMonth = calcTotals(m);
  const totalsAll = calcTotals(null);

  const q = ($("searchName").value || "").trim().toLowerCase();
  const root = $("slots");
  root.innerHTML = "";

  for(const slot of state.slots){
    if(q && !slot.name.toLowerCase().includes(q)) continue;
    root.insertAdjacentHTML("beforeend", slotCardHTML(slot, totalsMonth, totalsAll));
  }

  root.querySelectorAll("[data-open]").forEach(btn=>{
    btn.addEventListener("click", (e)=>{
      const slotId = Number(e.target.closest(".slot").dataset.slot);
      openSlotDialog(slotId);
    });
  });
}

function renderTodayLog(){
  const tk = todayKey();
  const todays = state.ops
    .filter(o=>o.dateKey===tk && !o.deleted)
    .slice()
    .reverse();

  if(todays.length===0){
    $("todayLog").innerHTML = `<div class="muted">Сегодня операций пока нет.</div>`;
    return;
  }

  const table = document.createElement("table");
  table.innerHTML = `
    <thead>
      <tr>
        <th>Когда</th><th>Слот</th><th>%</th><th>Приход</th><th>Слот получил</th><th>Хозяину</th><th>Прим.</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  const tb = table.querySelector("tbody");

  for(const x of todays.slice(0,80)){
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(x.at)}</td>
      <td>${escapeHtml(x.slotName)}</td>
      <td>${x.slotId===OWNER_SLOT_ID ? "—" : escapeHtml(String(x.pct))}</td>
      <td>${fmt(x.income)}</td>
      <td>${fmt(x.slotGet)}</td>
      <td>${fmt(x.ownerGet)}</td>
      <td>${x.note ? escapeHtml(x.note) : ""}</td>
    `;
    tb.appendChild(tr);
  }

  $("todayLog").innerHTML = "";
  $("todayLog").appendChild(table);
}

let dlgSlotId = null;

function openSlotDialog(slotId){
  dlgSlotId = slotId;
  const slot = getSlotById(slotId);
  if(!slot) return;

  $("dlgTitle").textContent = `Слот: ${slot.name}`;
  $("dlgName").value = slot.name;
  $("dlgPct").value = String(slot.pct ?? 0);
  $("dlgAmount").value = "";
  $("dlgNote").value = "";

  const isOwner = slotId === OWNER_SLOT_ID;
  $("dlgPct").disabled = isOwner;
  $("dlgPct").style.opacity = isOwner ? "0.6" : "1";

  updateDlgCalc();

  $("dlgSlot").showModal();
}

function closeSlotDialog(){
  $("dlgSlot").close();
  dlgSlotId = null;
}

function clampPct(p){
  if(!isFinite(p)) return 0;
  if(p<0) return 0;
  if(p>100) return 100;
  return Math.round(p);
}

function updateDlgCalc(){
  if(dlgSlotId===null) return;
  const slot = getSlotById(dlgSlotId);
  if(!slot) return;

  const isOwner = dlgSlotId===OWNER_SLOT_ID;

  const amount = Number($("dlgAmount").value || 0);
  const pct = isOwner ? 0 : clampPct(Number($("dlgPct").value));

  const slotGet = money(amount * pct / 100);
  const ownerGet = money(amount - slotGet);

  if(!amount || amount<=0){
    $("dlgCalc").textContent = isOwner
      ? "Для хозяина ввод суммы добавит приход целиком хозяину."
      : "Введи сумму — покажу расчёт.";
    return;
  }

  $("dlgCalc").textContent = isOwner
    ? `Приход ${fmt(amount)} → хозяину: ${fmt(amount)}`
    : `Приход ${fmt(amount)} → ${slot.name}: ${fmt(slotGet)} • остаток хозяину: ${fmt(ownerGet)}`;
}

function saveSlotSettings(){
  if(dlgSlotId===null) return;
  const slot = getSlotById(dlgSlotId);
  if(!slot) return;

  const newName = ($("dlgName").value || "").trim();
  if(!newName){
    alert("Имя слота не может быть пустым.");
    return;
  }
  slot.name = newName;

  if(dlgSlotId !== OWNER_SLOT_ID){
    slot.pct = clampPct(Number($("dlgPct").value));
  } else {
    slot.pct = 0;
  }

  saveState();
  render();
  $("dlgTitle").textContent = `Слот: ${slot.name}`;
  alert("✅ Сохранено.");
}

function addIncome(){
  if(dlgSlotId===null) return;
  const slot = getSlotById(dlgSlotId);
  if(!slot) return;

  const amount = Number($("dlgAmount").value);
  if(!isFinite(amount) || amount<=0){
    alert("Введи сумму больше 0.");
    return;
  }

  const tk = todayKey();
  const mk = monthKey();
  const note = ($("dlgNote").value || "").trim() || null;

  let pct = 0;
  let slotGet = 0;
  let ownerGet = 0;

  if(dlgSlotId === OWNER_SLOT_ID){
    pct = 0;
    slotGet = money(amount);
    ownerGet = 0; // не удваиваем хозяина
  } else {
    pct = clampPct(Number($("dlgPct").value));
    slotGet = money(amount * pct / 100);
    ownerGet = money(amount - slotGet);
  }

  state.ops.push({
    at: nowStamp(),
    dateKey: tk,
    monthKey: mk,
    slotId: dlgSlotId,
    slotName: slot.name,
    pct,
    income: money(amount),
    slotGet,
    ownerGet,
    note,
    deleted: false,
  });

  saveState();
  render();

  $("dlgAmount").value = "";
  $("dlgNote").value = "";
  updateDlgCalc();

  alert("✅ Добавлено.");
}

function findLastNonDeletedOpIndex(filterFn){
  for(let i=state.ops.length-1;i>=0;i--){
    const op = state.ops[i];
    if(op.deleted) continue;
    if(filterFn(op)) return i;
  }
  return -1;
}

function softDeleteOpAtIndex(idx){
  if(idx < 0 || idx >= state.ops.length) return false;
  const op = state.ops[idx];
  if(!op || op.deleted) return false;

  op.deleted = true;
  // кладём в стек для "Вернуть"
  state.deletedStack.push({ idx, opSnapshot: { ...op } });
  // ограничим стек, чтобы не раздувать
  if(state.deletedStack.length > 200) state.deletedStack.shift();

  return true;
}

function undoLastGlobal(){
  const idx = findLastNonDeletedOpIndex(() => true);
  if(idx === -1){
    alert("Нет операций для отмены.");
    return;
  }

  const op = state.ops[idx];
  const ok = confirm(
    `Отменить последнюю операцию?\n\n` +
    `${op.slotName}: приход ${fmt(op.income)}\n` +
    `Слот получил ${fmt(op.slotGet)}, хозяину ${fmt(op.ownerGet)}\n\n` +
    `Операцию можно будет вернуть кнопкой «Вернуть».`
  );
  if(!ok) return;

  softDeleteOpAtIndex(idx);
  saveState();
  render();
  alert("✅ Последняя операция отменена.");
}

function deleteLastForCurrentSlot(){
  if(dlgSlotId===null) return;
  const slot = getSlotById(dlgSlotId);
  if(!slot) return;

  const idx = findLastNonDeletedOpIndex((op) => op.slotId === dlgSlotId);
  if(idx === -1){
    alert("У этого слота нет операций для удаления.");
    return;
  }

  const op = state.ops[idx];
  const ok = confirm(
    `Удалить последнюю операцию этого слота?\n\n` +
    `${op.slotName}: приход ${fmt(op.income)}\n` +
    `Слот получил ${fmt(op.slotGet)}, хозяину ${fmt(op.ownerGet)}\n\n` +
    `Операцию можно будет вернуть кнопкой «Вернуть» сверху.`
  );
  if(!ok) return;

  softDeleteOpAtIndex(idx);
  saveState();
  render();
  alert("✅ Операция удалена (можно вернуть).");
}

function redoLastDeleted(){
  const stack = state.deletedStack || [];
  if(stack.length === 0){
    alert("Нечего возвращать.");
    return;
  }

  const last = stack.pop();
  const idx = last.idx;

  // если индекс не существует (теоретически), просто "оживим" по поиску
  if(idx >= 0 && idx < state.ops.length){
    state.ops[idx].deleted = false;
  } else {
    // fallback: добавим обратно
    const restored = { ...last.opSnapshot, deleted:false };
    state.ops.push(restored);
  }

  saveState();
  render();
  alert("✅ Операция возвращена.");
}

function openTotalsDialog(){
  ensureMonthPickerDefault();
  const m = $("monthPicker").value || monthKey();
  const tM = calcTotals(m);
  const tA = calcTotals(null);

  $("totalsHint").textContent = `Показаны итоги по слотам: за месяц (${m}) и за всё время. Удалённые операции не учитываются.`;

  const rows = [];
  for(const s of state.slots){
    const mGet = tM.bySlotMonth[s.id] || 0;
    const aGet = tA.bySlotAll[s.id] || 0;
    rows.push({ name:s.name, pct: s.id===OWNER_SLOT_ID ? "—" : String(s.pct), month:mGet, all:aGet });
  }
  rows.push({ name:"Хозяин — остаток", pct:"—", month:tM.ownerMonth, all:tA.ownerAll });

  const table = document.createElement("table");
  table.innerHTML = `
    <thead>
      <tr><th>Слот</th><th>%</th><th>За месяц</th><th>За всё время</th></tr>
    </thead>
    <tbody></tbody>
  `;
  const tb = table.querySelector("tbody");

  for(const r of rows){
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(r.name)}</td>
      <td>${escapeHtml(r.pct)}</td>
      <td>${fmt(r.month)}</td>
      <td>${fmt(r.all)}</td>
    `;
    tb.appendChild(tr);
  }

  const trSum = document.createElement("tr");
  trSum.innerHTML = `
    <td><b>ОБЩИЙ ПРИХОД</b></td>
    <td></td>
    <td><b>${fmt(tM.incomeMonth)}</b></td>
    <td><b>${fmt(tA.incomeAll)}</b></td>
  `;
  tb.appendChild(trSum);

  $("totalsTable").innerHTML = "";
  $("totalsTable").appendChild(table);

  $("dlgTotals").showModal();
}

function closeTotalsDialog(){ $("dlgTotals").close(); }

function exportCSV(){
  const header = ["date","time","slot","pct","income","slot_get","owner_get","note"].join(",");
  const lines = [header];

  for(const x of state.ops){
    if(x.deleted) continue;

    const parts = String(x.at).split(",").map(s=>s.trim());
    const time = parts[1] || "";
    lines.push([
      q(x.dateKey),
      q(time),
      q(x.slotName),
      q(x.slotId===OWNER_SLOT_ID ? "" : String(x.pct)),
      q(String(x.income)),
      q(String(x.slotGet)),
      q(String(x.ownerGet)),
      q(x.note || ""),
    ].join(","));
  }

  const blob = new Blob([lines.join("\n")], { type:"text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `percent_ops_${todayKey()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  function q(v){ return `"${String(v).replace(/"/g,'""')}"`; }
}

function resetMonth(){
  ensureMonthPickerDefault();
  const m = $("monthPicker").value || monthKey();
  if(!confirm(`Сбросить данные только за месяц ${m}?`)) return;

  // мягко “удалим” всё за месяц, чтобы тоже можно было вернуть (если надо)
  const idxs = [];
  for(let i=0;i<state.ops.length;i++){
    const op = state.ops[i];
    if(op.deleted) continue;
    if(op.monthKey === m) idxs.push(i);
  }
  if(idxs.length === 0){
    alert("За этот месяц нет операций.");
    return;
  }
  const ok = confirm(`Найдено ${idxs.length} операций за месяц ${m}. Удалить их? (Можно вернуть только по одной кнопкой «Вернуть».)`);
  if(!ok) return;

  for(const idx of idxs){
    // Важно: индексы не меняются, потому что мы не удаляем из массива
    softDeleteOpAtIndex(idx);
  }

  saveState();
  render();
  alert("✅ Месяц очищен (операции скрыты).");
}

function resetAll(){
  if(!confirm("Сбросить ВСЕ данные полностью?")) return;
  localStorage.removeItem(STORAGE_KEY);
  state = loadState();
  render();
  alert("✅ Всё очищено.");
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g,(m)=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[m]));
}

function render(){
  renderKPIs();
  renderSlots();
  renderTodayLog();
}

let state = loadState();

// --- events ---
$("monthPicker").addEventListener("change", render);
$("searchName").addEventListener("input", render);

$("btnOpenTotals").addEventListener("click", openTotalsDialog);
$("btnCloseTotals").addEventListener("click", closeTotalsDialog);

$("btnExport").addEventListener("click", exportCSV);
$("btnResetMonth").addEventListener("click", resetMonth);
$("btnResetAll").addEventListener("click", resetAll);

$("btnUndoLast").addEventListener("click", undoLastGlobal);
$("btnRedoLast").addEventListener("click", redoLastDeleted);

$("btnCloseDlg").addEventListener("click", closeSlotDialog);
$("btnSaveSlot").addEventListener("click", saveSlotSettings);
$("btnAddIncome").addEventListener("click", addIncome);
$("btnDeleteLastSlotOp").addEventListener("click", deleteLastForCurrentSlot);

$("dlgAmount").addEventListener("input", updateDlgCalc);
$("dlgPct").addEventListener("input", updateDlgCalc);

// init
(function init(){
  ensureMonthPickerDefault();
  render();
})();
