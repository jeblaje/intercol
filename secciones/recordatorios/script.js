const firebase = window.parent.INTERCOL_FIREBASE;
const form = document.querySelector("#reminderForm");
const list = document.querySelector("#reminderList");
const formStatus = document.querySelector("#formStatus");
const listStatus = document.querySelector("#listStatus");
const search = document.querySelector("#search");
const filters = [...document.querySelectorAll("[data-filter]")];
const labels = { pendiente:"Pendiente", en_progreso:"En progreso", finalizado:"Finalizado", cancelado:"Cancelado" };
let advisor = null, records = [], filter = "pendiente", editingId = "", stopSync, stopTechnicians, listState = "loading";
const active = record => ["pendiente", "en_progreso"].includes(record.estado);
const time = value => new Date(value).getTime();
const format = value => Number.isFinite(time(value)) ? new Date(value).toLocaleString("es-CO", { dateStyle:"medium", timeStyle:"short" }) : "Sin fecha";
function localInput(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function customerLinks(record) {
  const cedula = String(record.cedula || "").trim();
  if (!cedula || record.tipo === "interno") return null;
  const id = encodeURIComponent(cedula);
  const customer = `https://wisphub.net/clientes/ver/${id}@cibercitywisp/`;
  const links = [
    [`https://intercolwisp.smartolt.com/onu/configured?free_text=${id}&sort_by=id&sort_order=desc`, "Equipo en SmartOLT"],
    [customer + "#retab4", "Tickets en WispHub"],
    [customer + "#retab3", "Verificar pagos"],
    [customer, "Fecha de pago en WispHub"]
  ];
  const nav = element("nav", "reminder-links");
  nav.setAttribute("aria-label", "Enlaces del cliente");
  links.forEach(([href, label]) => {
    const link = element("a", "secondary", label + " ↗");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    nav.append(link);
  });
  return nav;
}
function syncType() {
  const client = form.elements.tipo.value === "cliente";
  document.querySelector("#clientFields").hidden = !client;
  document.querySelector("#recipientField").hidden = client;
  ["nombre", "cedula", "telefono", "medio"].forEach(key => { form.elements[key].disabled = !client; });
  ["nombre", "cedula", "telefono"].forEach(key => { form.elements[key].required = client; });
  form.elements.destinatario.disabled = client;
  form.elements.destinatario.required = !client;
}
function reset() {
  form.reset();
  editingId = "";
  const date = new Date(); date.setMinutes(date.getMinutes() + 5); date.setSeconds(0, 0);
  form.elements.fechaNotificacion.value = localInput(date);
  form.elements.asesor.value = advisor?.nombre || "";
  document.querySelector("#formTitle").textContent = "Nuevo recordatorio";
  document.querySelector("#save").textContent = "Guardar";
  document.querySelector("#cancelEdit").hidden = true;
  formStatus.textContent = "";
  syncType();
}
function edit(record) {
  editingId = record.id;
  ["tipo", "nombre", "cedula", "telefono", "medio", "destinatario", "descripcion", "tecnico", "estado", "ayudas"].forEach(key => {
    form.elements[key].value = record[key] || (key === "medio" ? "chat" : "");
  });
  form.elements.fechaNotificacion.value = localInput(record.fechaNotificacion);
  form.elements.asesor.value = record.asesor || advisor?.nombre || "";
  document.querySelector("#formTitle").textContent = "Editar recordatorio";
  document.querySelector("#save").textContent = "Guardar cambios";
  document.querySelector("#cancelEdit").hidden = false;
  syncType();
  formStatus.textContent = "Editando recordatorio.";
  form.elements.descripcion.focus();
}
function errorText(error) {
  return error?.code === "permission-denied" ? "Firebase no permitió esta operación." : error?.message || "No se pudo guardar. Revisa tu conexión.";
}
const finishDialog = document.querySelector("#finishDialog");
const finishForm = document.querySelector("#finishForm");
const finishStatus = document.querySelector("#finishStatus");
// Pregunta qué acción se realizó y guarda con save(); devuelve false si se cancela.
function askFinalNote(previous, save) {
  const field = finishForm.elements.notaFinal;
  const buttons = [...finishForm.querySelectorAll("button")];
  field.value = previous || "";
  finishStatus.textContent = "";
  finishDialog.showModal();
  field.focus();
  return new Promise(resolve => {
    let saving = false, finished = false;
    // El evento close puede llegar tarde: se responde al cerrar y close solo cubre Escape.
    const close = () => { finishDialog.close(); resolve(finished); };
    const finish = async text => {
      if (saving) return;
      saving = true; buttons.forEach(button => { button.disabled = true; });
      finishStatus.textContent = "Guardando…";
      try {
        // Sin nota no se envía el campo, salvo que haya que borrar una anterior.
        await save(text || previous ? { notaFinal:text } : {});
        finished = true;
      } catch (error) {
        finishStatus.textContent = text && error?.code === "permission-denied"
          ? "Firebase no permitió guardar la nota. Puedes finalizar sin nota." : errorText(error);
      } finally { saving = false; buttons.forEach(button => { button.disabled = false; }); }
      if (finished) close();
    };
    finishForm.onsubmit = event => { event.preventDefault(); finish(field.value.trim()); };
    document.querySelector("#finishWithoutNote").onclick = () => finish("");
    document.querySelector("#finishCancel").onclick = close;
    finishDialog.oncancel = event => { if (saving) event.preventDefault(); };
    finishDialog.onclose = () => { if (!finishDialog.open) resolve(finished); };
  });
}
async function changeStatus(record, select) {
  if (select.value === "finalizado") {
    const finished = await askFinalNote(record.notaFinal, note => firebase.saveReminder(record.id, { estado:"finalizado", ...note }));
    if (finished) listStatus.textContent = "Recordatorio finalizado.";
    else select.value = record.estado;
    return;
  }
  select.disabled = true;
  try {
    await firebase.saveReminder(record.id, { estado:select.value });
    listStatus.textContent = "Estado actualizado.";
  } catch (error) {
    select.value = record.estado;
    listStatus.textContent = errorText(error);
  } finally { select.disabled = false; }
}
function render() {
  const term = search.value.trim().toLocaleLowerCase("es");
  const visible = records.filter(record => (!filter || record.estado === filter) &&
    (!term || [record.nombre, record.cedula, record.telefono, record.descripcion, record.destinatario, record.tecnico, record.ayudas, record.notaFinal].join(" ").toLocaleLowerCase("es").includes(term)))
    .sort((a, b) => Number(active(b)) - Number(active(a)) || time(a.fechaNotificacion) - time(b.fechaNotificacion));
  document.querySelector("#count").textContent = "(" + visible.length + ")";
  filters.forEach(button => {
    button.classList.toggle("active", button.dataset.filter === filter);
    button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
  });
  list.replaceChildren();
  if (listState !== "ready") return;
  if (!visible.length) { list.append(element("p", "empty", records.length ? "No hay coincidencias." : "Aún no hay recordatorios.")); return; }
  visible.forEach(record => {
    const card = element("article", "reminder-card");
    const header = element("div", "card-heading");
    header.append(element("strong", "", record.tipo === "interno" ? record.destinatario || "Aviso interno" : record.nombre || "Cliente"));
    header.append(element("span", "badge " + record.estado, labels[record.estado] || record.estado));
    card.append(header);
    const due = active(record) && time(record.fechaNotificacion) <= Date.now();
    card.append(element("p", due ? "due" : "meta", (due ? "Para recordar · " : "Aviso · ") + format(record.fechaNotificacion)));
    if (record.tipo !== "interno") card.append(element("p", "meta", [record.cedula && "Cédula " + record.cedula, record.telefono, record.medio].filter(Boolean).join(" · ")));
    card.append(element("p", "description", record.descripcion || ""));
    card.append(element("p", "meta", "Asesor · " + (record.asesor || "Sin identificar")));
    const links = customerLinks(record);
    if (links) card.append(links);
    if (record.tecnico) card.append(element("p", "meta", "Técnico · " + record.tecnico));
    if (record.ayudas) card.append(element("p", "meta", "Ayudas · " + record.ayudas));
    if (record.estado === "finalizado" && record.notaFinal) card.append(element("p", "final-note", "Acción realizada · " + record.notaFinal));
    const actions = element("div", "card-actions");
    const select = element("select"); select.setAttribute("aria-label", "Cambiar estado");
    Object.entries(labels).forEach(([value, label]) => { const option = element("option", "", label); option.value = value; select.append(option); });
    select.value = record.estado;
    select.addEventListener("change", () => changeStatus(record, select));
    const button = element("button", "secondary", "Editar"); button.type = "button"; button.addEventListener("click", () => edit(record));
    const remove = element("button", "secondary delete-reminder", "Eliminar");
    remove.type = "button";
    remove.addEventListener("click", async () => {
      if (!window.confirm("¿Eliminar este recordatorio? Esta acción no se puede deshacer.")) return;
      remove.disabled = true;
      listStatus.textContent = "Eliminando recordatorio…";
      try {
        await firebase.deleteReminder(record.id);
        if (editingId === record.id) reset();
        listStatus.textContent = "Recordatorio eliminado.";
      } catch (error) {
        listStatus.textContent = errorText(error);
        remove.disabled = false;
      }
    });
    actions.append(select, button, remove); card.append(actions); list.append(card);
  });
}
function readReminderData() {
  const values = Object.fromEntries(new FormData(form));
  const date = new Date(values.fechaNotificacion);
  if (!Number.isFinite(date.getTime())) throw new Error("Selecciona una fecha válida.");
  const client = values.tipo === "cliente";
  if (client && (!values.nombre.trim() || !values.cedula.trim() || !values.telefono.trim())) {
    throw new Error("Completa el nombre, la cédula y el teléfono del cliente.");
  }
  if (!client && !(values.destinatario || "").trim()) throw new Error("Escribe a quién debes avisar.");
  if (!values.descripcion.trim()) throw new Error("Escribe una descripción del recordatorio.");
  return {
    tipo:values.tipo, nombre:client ? values.nombre.trim() : "", cedula:client ? values.cedula.trim() : "",
    telefono:client ? values.telefono.trim() : "", medio:client ? values.medio : "",
    destinatario:client ? "" : (values.destinatario || "").trim(),
    descripcion:values.descripcion.trim(), fechaNotificacion:date.toISOString(),
    tecnico:window.parent.INTERCOL_FIREBASE.canonicalizeTechnician(values.tecnico || ""),
    asesor:advisor.nombre, estado:values.estado, ayudas:(values.ayudas || "").trim()
  };
}
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!advisor || !firebase?.saveReminder) { formStatus.textContent = "Inicia sesión para guardar."; return; }
  if (!form.reportValidity()) return;
  let data;
  try { data = readReminderData(); } catch (error) { formStatus.textContent = error.message; return; }
  const button = document.querySelector("#save"); button.disabled = true;
  try {
    const id = editingId, original = records.find(record => record.id === id);
    if (data.estado === "finalizado" && original?.estado !== "finalizado") {
      const finished = await askFinalNote(original?.notaFinal, note => firebase.saveReminder(id, { ...data, ...note }));
      if (!finished) return;
    } else await firebase.saveReminder(id, data);
    const wasEditing = Boolean(id); reset();
    formStatus.textContent = wasEditing ? "Recordatorio actualizado." : "Recordatorio guardado.";
  } catch (error) {
    formStatus.textContent = errorText(error);
  }
  finally { button.disabled = false; }
});
form.elements.tipo.addEventListener("change", syncType);
document.querySelector("#cancelEdit").addEventListener("click", () => { reset(); });
search.addEventListener("input", render);
filters.forEach(button => button.addEventListener("click", () => { filter = button.dataset.filter; render(); }));
const alertsButton = document.querySelector("#enableAlerts");
const alertStatus = document.querySelector("#alertStatus");
function alertLabel() {
  const api = window.parent.Notification;
  alertsButton.disabled = !api || api.permission === "granted" || api.permission === "denied";
  alertsButton.textContent = !api ? "Alertas no disponibles" : api.permission === "granted" ? "Alertas activadas" : api.permission === "denied" ? "Alertas bloqueadas" : "Activar alertas del navegador";
  alertStatus.textContent = "Mantén INTERCOL abierto para recibir avisos programados.";
}
alertsButton.addEventListener("click", async () => {
  try { await window.parent.Notification.requestPermission(); alertLabel(); }
  catch { alertStatus.textContent = "No se pudieron activar las alertas del navegador."; }
});
window.addEventListener("message", event => {
  if (event.source !== window.parent) return;
  if (event.data?.type === "INTERCOL_THEME") {
    document.documentElement.dataset.theme = event.data.theme;
    Object.entries(event.data.variables || {}).forEach(([key, value]) => document.documentElement.style.setProperty(key, value));
  }
  if (event.data?.type !== "INTERCOL_AUTH_STATE") return;
  stopSync?.(); stopTechnicians?.(); stopSync = stopTechnicians = null;
  advisor = event.data.user && event.data.profile ? { uid:event.data.user.uid, nombre:event.data.profile.asesor || event.data.profile.usuario || "Asesor" } : null;
  if (finishDialog.open) finishDialog.close();
  records = []; listState = "loading"; reset(); render();
  if (!advisor || !firebase?.subscribeSharedReminders) { listState = "unavailable"; listStatus.textContent = "Inicia sesión para consultar los recordatorios."; return; }
  listStatus.textContent = "Cargando recordatorios…";
  stopSync = firebase.subscribeSharedReminders(items => { records = items; listState = "ready"; listStatus.textContent = ""; render(); }, error => { listState = "error"; listStatus.textContent = errorText(error); render(); });
  stopTechnicians = firebase.subscribeTechnicians(names => {
    const options = document.querySelector("#technicianOptions"); options.replaceChildren();
    names.forEach(name => { const option = element("option"); option.value = name; options.append(option); });
  }, () => {});
});
reset(); render(); alertLabel();
let dueSignature = "";
setInterval(() => {
  const next = records.filter(record => active(record) && time(record.fechaNotificacion) <= Date.now()).map(record => record.id).join("|");
  if (next !== dueSignature) { dueSignature = next; render(); }
}, 15000);
window.parent.postMessage({ type:"INTERCOL_SECTION_READY" }, "*");
