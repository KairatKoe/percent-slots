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
      // логи операций: {at, dateKey, monthKey, slotId, slotName, pct, income, slotGet, ownerGet, note}
      ops: [],
    };
  }
  try { return JSON.parse(raw); }
  catch { localStorage.removeItem(STORAGE_KEY); return loadState(); }
}
function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

function getSlotById(id){ return state.slots.find(s=>s.id===id); }

function calcTotals(filterMonth=null){
  // returns { incomeAll, bySlotAll{}, ownerAll, incomeMonth, bySlotMonth{}, ownerMonth }
  const bySlotAll = {};
  const bySlotMonth = {};
  let incomeAll=0, incomeMonth=0;
  let ownerAll=0, ownerMonth=0;

  for(const op of state.ops){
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

  // хозяин — это накопленный остаток (ownerGet), а также его собственный слот может получать pct-долю (если вдруг pct>0)
  // Но по ТЗ остаток всегда идёт хозяину. Мы показываем именно остаток.
  $("kpiOwnerAll").textContent = fmt(t.ownerAll);
  $("kpiOwnerMonth").textContent = fmt(t.ownerMonth);

  $("todayLine").textContent = `Дата на устройстве: ${todayKey()} (месяц: ${m}). Всё сохраняется в телефоне автоматически.`;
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
  const todays = state.ops.filter(o=>o.dateKey===tk).slice().reverse();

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

  // хозяину процент не нужен (чтобы не путались)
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
    // хозяин: весь приход хозяину
    pct = 0;
    slotGet = money(amount);
    ownerGet = 0; // чтобы не удваивать (остаток и так у хозяина)
  } else {
    pct = clampPct(Number($("dlgPct").value));
    slotGet = money(amount * pct / 100);
    ownerGet = money(amount - slotGet);
  }

  // пишем операцию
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
  });

  saveState();
  render();

  $("dlgAmount").value = "";
  $("dlgNote").value = "";
  updateDlgCalc();

  alert("✅ Добавлено.");
}

function openTotalsDialog(){
  ensureMonthPickerDefault();
  const m = $("monthPicker").value || monthKey();
  const tM = calcTotals(m);
  const tA = calcTotals(null);

  $("totalsHint").textContent = `Показаны итоги по слотам: за месяц (${m}) и за всё время.`;

  const rows = [];
  for(const s of state.slots){
    const mGet = tM.bySlotMonth[s.id] || 0;
    const aGet = tA.bySlotAll[s.id] || 0;
    rows.push({ name:s.name, pct: s.id===OWNER_SLOT_ID ? "—" : String(s.pct), month:mGet, all:aGet });
  }

  // добавим отдельной строкой "Хозяин (остаток)"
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

  // итоги прихода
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
  // выгружаем все операции
  const header = ["date","time","slot","pct","income","slot_get","owner_get","note"].join(",");
  const lines = [header];

  for(const x of state.ops){
    // at: "dd.mm.yyyy, hh:mm:ss" (в ru-RU) — возьмём time отдельно как есть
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
  state.ops = state.ops.filter(o=>o.monthKey !== m);
  saveState();
  render();
  alert("✅ Месяц очищен.");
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

$("btnCloseDlg").addEventListener("click", closeSlotDialog);
$("btnSaveSlot").addEventListener("click", saveSlotSettings);
$("btnAddIncome").addEventListener("click", addIncome);

$("dlgAmount").addEventListener("input", updateDlgCalc);
$("dlgPct").addEventListener("input", updateDlgCalc);

// init
(function init(){
  ensureMonthPickerDefault();
  render();
})();
