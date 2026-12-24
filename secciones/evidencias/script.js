const firebase = window.parent.INTERCOL_FIREBASE;
const form = document.querySelector("#evidenceForm");
const list = document.querySelector("#recordList");
const search = document.querySelector("#searchInput");
const statusFilterButtons = [...document.querySelectorAll("[data-status-filter]")];
const dateFrom = document.querySelector("#dateFrom");
const dateTo = document.querySelector("#dateTo");
const tvError = document.querySelector("#tvError");
const tvNumberWrap = document.querySelector("#tvNumberWrap");
const tvNumber = form.elements.numeroTv;
const technicianInput = form.elements.tecnico;
const technicianOptions = document.querySelector("#technicianOptions");
const errorLabels = { caja:"Caja", puertos:"Puertos", "hoja-puerto":"Hoja de puerto", casa:"Casa", equipo:"Equipo", tv:"TV", serial:"Serial", recibo:"Recibo", direccion:"Dirección", cedula:"Cédula", "en-progreso":"En progreso" };
const statusLabels = { pendiente:"Pendiente", en_progreso:"En progreso", corregida:"Corregida" };
let records = [];
let advisor = null;
let stopSync = null;
let stopTechnicians = null;
let editingId = "";
let editingRecord = null;
let editingCorrectedErrors = [];
let activeStatusFilter = "";
const openHistories = new Set();
const historyFieldLabels = { nombre:"Nombre", cedula:"Cédula", direccion:"Dirección", barrio:"Barrio", tecnico:"Técnico", estado:"Estado", fechaInstalacion:"Fecha de instalación", fechaCorreccion:"Fecha de corrección", errores:"Errores", erroresCorregidos:"Errores corregidos", notas:"Notas", numeroTv:"Número de TV" };

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
const localToday = () => { const date = new Date(); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const dateKey = value => String(value ?? "").slice(0, 10);
const dateLabel = value => { const key = dateKey(value); if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return "Sin fecha"; const [year, month, day] = key.split("-"); return `${day}/${month}/${year}`; };
const normalized = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").trim();
function setStatus(message, error = false) { const status = document.querySelector("#formStatus"); status.textContent = message; status.classList.toggle("is-error", error); }
function syncTvNumber() { tvNumberWrap.hidden = !tvError.checked; tvNumber.required = tvError.checked; if (!tvError.checked) tvNumber.value = ""; }
function deriveStatus(errors, corrected) {
  const allErrors = Array.isArray(errors) ? errors : [];
  const completed = Array.isArray(corrected) ? corrected : [];
  if (!allErrors.length || !completed.length) return "pendiente";
  return allErrors.every(error => completed.includes(error)) ? "corregida" : "en_progreso";
}
function evidenceStatus(record) { return Array.isArray(record.erroresCorregidos) ? deriveStatus(record.errores, record.erroresCorregidos) : (record.estado || "pendiente"); }
function updateStatePreview() {
  const errors = formDataErrors();
  const corrected = editingCorrectedErrors.filter(error => errors.includes(error));
  form.elements.estado.value = deriveStatus(errors, corrected);
}
function resetForm() {
  form.reset();
  form.elements.recordId.value = "";
  form.elements.asesor.value = advisor?.nombre || "";
  form.elements.estado.value = "pendiente";
  form.elements.fechaInstalacion.value = localToday();
  editingId = "";
  editingRecord = null;
  editingCorrectedErrors = [];
  document.querySelector("#formTitle").textContent = "Nueva evidencia";
  document.querySelector("#saveButton").textContent = "Guardar evidencia";
  document.querySelector("#cancelEdit").hidden = true;
  syncTvNumber();
}
function renderTechnicianOptions(names) {
  technicianOptions.replaceChildren(...names.map(name => {
    const option = document.createElement("option");
    option.value = name;
    return option;
  }));
}
function errorNames(record) { return (Array.isArray(record.errores) ? record.errores : []).map(key => errorLabels[key] || key); }
function historyDate(value) {
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Fecha desconocida" : new Intl.DateTimeFormat("es-CO", { dateStyle:"medium", timeStyle:"short" }).format(date);
}
function historyValue(value) {
  if (Array.isArray(value)) return value.map(item => errorLabels[item] || item).join(", ") || "Sin valor";
  return String(value ?? "").trim() || "Sin valor";
}
function historyMarkup(record) {
  const entries = Array.isArray(record.historial) ? [...record.historial] : [];
  if (!entries.length && record.creadoEn) entries.push({ accion:"creada", asesor:record.asesor, fecha:record.creadoEn, cambios:[] });
  const rows = entries.reverse().map(entry => {
    const changes = (Array.isArray(entry.cambios) ? entry.cambios : []).map(change => `<li><strong>${escapeHtml(historyFieldLabels[change.campo] || change.campo)}</strong> · ${escapeHtml(historyValue(change.antes))} → ${escapeHtml(historyValue(change.despues))}</li>`).join("");
    return `<li><strong>${escapeHtml(entry.asesor || "Asesor")}</strong> · ${escapeHtml(historyDate(entry.fecha))} · ${entry.accion === "creada" ? "Creó la evidencia" : "Actualizó la evidencia"}${changes ? `<ul>${changes}</ul>` : ""}</li>`;
  }).join("");
  return `<details class="evidence-history" data-history="${escapeHtml(record.id)}"${openHistories.has(record.id) ? " open" : ""}><summary>Historial de cambios (${entries.length})</summary>${rows ? `<ol>${rows}</ol>` : '<p>No hay cambios anteriores registrados.</p>'}</details>`;
}
function evidenceLinks(record) {
  const id = encodeURIComponent(String(record.cedula || "").trim());
  if (!id) return "";
  const customer = `https://wisphub.net/clientes/ver/${id}@cibercitywisp/`;
  const links = [[`https://intercolwisp.smartolt.com/onu/configured?free_text=${id}&sort_by=id&sort_order=desc`, "Equipo en SmartOLT"], [`${customer}#retab4`, "Tickets en Wisphub"], [`${customer}#retab3`, "Historial de pago"], [customer, "Ver cliente"]];
  return `<nav class="evidence-links" aria-label="Enlaces del cliente">${links.map(([url, label]) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ↗</a>`).join("")}</nav>`;
}
function render() {
  const term = normalized(search.value);
  const wanted = activeStatusFilter;
  const from = dateFrom.value;
  const to = dateTo.value;
  const invalidRange = Boolean(from && to && from > to);
  document.querySelector("#dateFilterStatus").textContent = invalidRange ? "La fecha inicial debe ser anterior o igual a la final. Corrige el rango o pulsa Limpiar." : "";
  const visible = records.filter(record => {
    const installationDate = dateKey(record.fechaInstalacion);
    const currentStatus = evidenceStatus(record);
    const searchable = [record.nombre, record.cedula, record.direccion, record.barrio, record.tecnico, record.asesor, currentStatus, record.numeroTv, record.notas, ...errorNames(record)].map(normalized).join(" ");
    return !invalidRange && (!wanted || currentStatus === wanted)
      && (!term || searchable.includes(term))
      && (!from || (installationDate && installationDate >= from))
      && (!to || (installationDate && installationDate <= to));
  }).sort((a, b) => dateKey(a.fechaInstalacion).localeCompare(dateKey(b.fechaInstalacion)) || String(a.nombre).localeCompare(String(b.nombre), "es"));

  document.querySelector("#totalCount").textContent = records.length;
  document.querySelector("#pendingCount").textContent = records.filter(record => evidenceStatus(record) === "pendiente").length;
  document.querySelector("#progressCount").textContent = records.filter(record => evidenceStatus(record) === "en_progreso").length;
  document.querySelector("#correctedCount").textContent = records.filter(record => evidenceStatus(record) === "corregida").length;
  document.querySelector("#recordCount").textContent = visible.length;
  statusFilterButtons.forEach(button => {
    const active = button.dataset.statusFilter === activeStatusFilter;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  list.innerHTML = visible.map(record => {
    const currentStatus = evidenceStatus(record);
    const corrected = new Set(Array.isArray(record.erroresCorregidos) ? record.erroresCorregidos : []);
    const todos = (Array.isArray(record.errores) ? record.errores : []).map(key => {
      const done = corrected.has(key);
      return `<label class="todo-error${done ? " is-corrected" : ""}"><input type="checkbox" data-correct-error="${escapeHtml(key)}" data-record-id="${escapeHtml(record.id)}"${done ? " checked" : ""}><span>${escapeHtml(errorLabels[key] || key)}${key === "tv" && record.numeroTv ? ` · N.º ${escapeHtml(record.numeroTv)}` : ""}</span></label>`;
    }).join("");
    const notes = String(record.notas || "").trim() ? `<div class="evidence-notes"><strong>Notas:</strong> ${escapeHtml(record.notas)}</div>` : "";
    return `<article class="evidence-card"><div><div class="evidence-top"><strong>${escapeHtml(record.nombre)}</strong><span class="status-badge status-${escapeHtml(currentStatus)}">${escapeHtml(statusLabels[currentStatus] || currentStatus)}</span></div><div class="evidence-meta">Cédula: ${escapeHtml(record.cedula)} · Barrio: ${escapeHtml(record.barrio)} · Fecha de instalación: ${escapeHtml(dateLabel(record.fechaInstalacion))}${record.fechaCorreccion ? ` · Corrección anterior: ${escapeHtml(dateLabel(record.fechaCorreccion))}` : ""}</div><div class="evidence-meta">Dirección: ${escapeHtml(record.direccion)} · Técnico: ${escapeHtml(record.tecnico)} · Asesor: ${escapeHtml(record.asesor)}</div>${todos ? `<div class="todo-errors" aria-label="Errores por corregir">${todos}</div>` : '<div class="evidence-meta">Sin errores marcados</div>'}${notes}${evidenceLinks(record)}${historyMarkup(record)}</div><div class="evidence-actions"><button type="button" data-edit="${escapeHtml(record.id)}">Editar</button><button type="button" class="delete" data-delete="${escapeHtml(record.id)}">Eliminar</button></div></article>`;
  }).join("");
  const empty = document.querySelector("#emptyState");
  empty.hidden = visible.length > 0;
  empty.textContent = records.length ? "No hay evidencias que coincidan con los filtros." : "Aún no hay evidencias registradas.";
  window.parent.postMessage({ type:"INTERCOL_SECTION_RESIZE", height:document.documentElement.scrollHeight }, "*");
}
function beginEdit(record) {
  if (!record) return;
  editingId = record.id;
  editingRecord = record;
  form.elements.recordId.value = record.id;
  ["nombre", "cedula", "direccion", "barrio", "tecnico", "estado", "fechaInstalacion"].forEach(key => { form.elements[key].value = record[key] || ""; });
  technicianInput.value = firebase?.canonicalizeTechnician?.(record.tecnico) || String(record.tecnico || "").toLocaleUpperCase("es");
  form.elements.asesor.value = advisor?.nombre || "";
  const errors = Array.isArray(record.errores) ? record.errores : [];
  editingCorrectedErrors = Array.isArray(record.erroresCorregidos) ? [...record.erroresCorregidos] : [];
  form.querySelectorAll('input[name="errores"]').forEach(input => { input.checked = errors.includes(input.value); });
  form.elements.notas.value = record.notas || "";
  tvNumber.value = record.numeroTv || "";
  syncTvNumber();
  updateStatePreview();
  document.querySelector("#formTitle").textContent = "Editar evidencia";
  document.querySelector("#saveButton").textContent = "Guardar cambios";
  document.querySelector("#cancelEdit").hidden = false;
  setStatus(`Editando la evidencia de ${record.nombre}.`);
  form.elements.nombre.focus();
}
function collectData() {
  const data = Object.fromEntries(new FormData(form).entries());
  data.errores = formDataErrors();
  data.erroresCorregidos = editingCorrectedErrors.filter(error => data.errores.includes(error));
  data.estado = deriveStatus(data.errores, data.erroresCorregidos);
  data.notas = String(data.notas || "").trim();
  data.numeroTv = data.errores.includes("tv") ? String(data.numeroTv || "").trim() : "";
  data.nombre = String(data.nombre || "").trim();
  data.cedula = String(data.cedula || "").trim();
  data.direccion = String(data.direccion || "").trim();
  data.barrio = String(data.barrio || "").trim();
  data.tecnico = firebase?.canonicalizeTechnician?.(data.tecnico) || String(data.tecnico || "").trim().toLocaleUpperCase("es");
  data.asesor = editingRecord?.asesor || advisor.nombre;
  data.asesorUid = editingRecord?.asesorUid || advisor.uid;
  delete data.recordId;
  return data;
}
function formDataErrors() { return [...form.querySelectorAll('input[name="errores"]:checked')].map(input => input.value); }
async function saveCorrectedError(record, errorKey, checked, input) {
  input.disabled = true;
  const status = document.querySelector("#listStatus");
  status.textContent = checked ? `Marcando “${errorLabels[errorKey] || errorKey}” como corregido…` : `Reabriendo “${errorLabels[errorKey] || errorKey}”…`;
  try {
    await firebase.updateEvidenceRecord(record.id, null, advisor?.nombre, { key:errorKey, checked });
    status.textContent = checked ? "Error marcado como corregido; estado actualizado." : "Error reabierto; estado actualizado.";
  } catch (error) {
    console.error("No se pudo actualizar el error de la evidencia:", error);
    status.textContent = error?.code === "permission-denied" ? "Firebase bloqueó el cambio. Revisa el permiso Editar de Evidencias y publica las reglas actualizadas." : `No se pudo actualizar el error: ${error?.message || "revisa la conexión."}`;
    render();
  } finally { input.disabled = false; }
}
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!advisor) { setStatus("Inicia sesión para guardar evidencias.", true); return; }
  if (!form.reportValidity()) return;
  if (!firebase?.createEvidenceRecord || !firebase?.updateEvidenceRecord) {
    setStatus("La conexión de INTERCOL no cargó las funciones de Evidencias. Recarga la página con Ctrl+F5.", true);
    return;
  }
  const button = document.querySelector("#saveButton");
  let data;
  try { data = collectData(); }
  catch (error) { setStatus(error?.message || "No se pudieron preparar los datos.", true); return; }
  const controls = [...form.querySelectorAll("input, select, textarea")].map(input => [input, input.disabled]);
  controls.forEach(([input]) => { input.disabled = true; });
  button.disabled = true;
  button.textContent = "Guardando…";
  setStatus(editingId ? "Guardando cambios…" : "Guardando evidencia…");
  const waiting = setTimeout(() => {
    setStatus("Firebase todavía no confirma el guardado. No repitas el envío mientras está pendiente.", true);
  }, 15000);
  try {
    if (editingId) await firebase.updateEvidenceRecord(editingId, data, advisor.nombre);
    else await firebase.createEvidenceRecord(data, advisor.nombre);
    setStatus(editingId ? "Evidencia actualizada." : "Evidencia guardada.");
    resetForm();
  } catch (error) {
    console.error("No se pudo guardar la evidencia:", error);
    const code = String(error?.code || "").replace(/^firestore\//, "");
    setStatus(`No se pudo guardar${code ? ` (${code})` : ""}: ${error?.message || "revisa la conexión e inténtalo de nuevo."}`, true);
  } finally {
    clearTimeout(waiting);
    controls.forEach(([input, disabled]) => { input.disabled = disabled; });
    button.disabled = false;
    button.textContent = editingId ? "Guardar cambios" : "Guardar evidencia";
  }
});
document.querySelector("#cancelEdit").addEventListener("click", () => { resetForm(); setStatus(""); });
form.querySelectorAll('input[name="errores"]').forEach(input => input.addEventListener("change", () => { if (input === tvError) syncTvNumber(); updateStatePreview(); }));
[search, dateFrom, dateTo].forEach(input => input.addEventListener(input === search ? "input" : "change", render));
statusFilterButtons.forEach(button => button.addEventListener("click", () => { activeStatusFilter = button.dataset.statusFilter; render(); }));
document.querySelector("#clearFilters").addEventListener("click", () => { search.value = ""; activeStatusFilter = ""; dateFrom.value = ""; dateTo.value = ""; render(); });
list.addEventListener("change", event => {
  const input = event.target.closest("[data-correct-error]");
  if (!input) return;
  const record = records.find(item => item.id === input.dataset.recordId);
  if (record) saveCorrectedError(record, input.dataset.correctError, input.checked, input);
});
list.addEventListener("toggle", event => {
  const details = event.target.closest("[data-history]");
  if (!details) return;
  if (details.open) openHistories.add(details.dataset.history); else openHistories.delete(details.dataset.history);
}, true);
list.addEventListener("click", async event => {
  const editButton = event.target.closest("[data-edit]");
  const deleteButton = event.target.closest("[data-delete]");
  if (editButton) { beginEdit(records.find(record => record.id === editButton.dataset.edit)); return; }
  if (!deleteButton) return;
  const record = records.find(item => item.id === deleteButton.dataset.delete);
  if (!record || !window.confirm(`¿Eliminar la evidencia de ${record.nombre}? Esta acción no se puede deshacer.`)) return;
  try { await firebase.deleteEvidenceRecord(record.id); setStatus("Evidencia eliminada."); }
  catch (error) { setStatus(error?.code === "permission-denied" ? "No tienes permiso para eliminar esta evidencia." : "No se pudo eliminar la evidencia.", true); }
});
window.addEventListener("message", event => {
  if (event.data?.type === "INTERCOL_THEME") {
    document.documentElement.dataset.theme = event.data.theme || "light";
    Object.entries(event.data.variables || {}).forEach(([name, value]) => document.documentElement.style.setProperty(name, value));
  }
  if (event.data?.type !== "INTERCOL_AUTH_STATE") return;
  if (stopSync) { stopSync(); stopSync = null; }
  if (stopTechnicians) { stopTechnicians(); stopTechnicians = null; }
  if (!event.data.user || !event.data.profile) {
    advisor = null; records = []; renderTechnicianOptions([]); resetForm(); render();
    document.querySelector("#syncStatus").textContent = "Inicia sesión";
    setStatus("Inicia sesión para consultar y guardar evidencias.", true);
    return;
  }
  advisor = { uid:event.data.user.uid, nombre:event.data.profile.asesor || event.data.profile.usuario || "Asesor" };
  form.elements.asesor.value = advisor.nombre;
  document.querySelector("#syncStatus").textContent = "Sincronizado";
  setStatus("Cargando evidencias…");
  stopSync = firebase.subscribeEvidenceRecords(items => { records = items; render(); setStatus(""); }, error => {
    console.error("No se pudieron cargar evidencias:", error);
    document.querySelector("#syncStatus").textContent = "Error de sincronización";
    setStatus(error?.code === "permission-denied" ? "Firebase bloqueó la lectura compartida. Publica las reglas actualizadas de Firestore." : "No se pudieron cargar evidencias. Revisa tu conexión.", true);
  });
  if (firebase?.subscribeTechnicians) {
    stopTechnicians = firebase.subscribeTechnicians(renderTechnicianOptions, error => console.warn("No se pudo cargar la lista compartida de técnicos:", error));
  }
});
technicianInput.addEventListener("input", () => {
  const start = technicianInput.selectionStart;
  const end = technicianInput.selectionEnd;
  technicianInput.value = technicianInput.value.toLocaleUpperCase("es");
  technicianInput.setSelectionRange(start, end);
});
window.parent.postMessage({ type:"INTERCOL_SECTION_READY" }, "*");
new ResizeObserver(() => window.parent.postMessage({ type:"INTERCOL_SECTION_RESIZE", height:document.documentElement.scrollHeight }, "*")).observe(document.documentElement);
form.elements.fechaInstalacion.value = localToday();
syncTvNumber();
render();
