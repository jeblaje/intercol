const THEME_KEY = "intercol_theme_v2";
const VIEW_KEY = "intercol_active_view_v1";

window.addEventListener("error", event => {
  if (event.target instanceof HTMLScriptElement && event.target.type === "module") {
    window.__INTERCOL_FIREBASE_LOAD_ERROR = "No se pudo cargar el módulo de Firebase o una de sus dependencias.";
    console.error("Falló la carga del módulo de Firebase:", event.target.src || event.message);
  }
}, true);


const state = {
  sections: Array.isArray(window.INTERCOL_SECTIONS) ? window.INTERCOL_SECTIONS : [],
  activeView: "dashboard",
  activeSectionId: null,
  temporaryMessages: [],
  temporaryMessagesError: "",
  supportConfig: { soporte: { arriba: [], abajo: [], sanJuan: [], riohacha: [] }, ventas: { valledupar: [], pueblos: [] } },
  supportConfigError: "",
  adjustmentZones: [{ nombre: "Zona general", valor: 15000 }, { nombre: "Zona especial", valor: 20000 }],
  adjustmentZonesError: "",
  currentUser: null,
  advisorProfile: null,
  workspaceRole: "",
  adminPanelAccess: false,
  chatAccess: false,
  chatUnreadCount: 0,
  sectionPermissions: null,
  systemAdmin: false,
  pendingSectionId: null,
  pendingInvoiceId: null,
  pendingInvoiceDraft: null,
  pendingVerifiedBoxEditId: null,
  pendingBoxVerification: null,
  pendingClientId: null,
  pendingClientProcessType: "",
  invoiceNotifications: [],
  invoiceToastStartedAt: new Map(),
  theme: loadTheme()
};

const $ = (selector) => document.querySelector(selector);
const content = $("#content");

function loadTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "dark" || saved === "light") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function saveCurrentView() {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify({ view: state.activeView, sectionId: state.activeSectionId }));
  } catch { /* Keep navigation usable if browser storage is unavailable. */ }
}

function loadCurrentView() {
  try {
    return JSON.parse(localStorage.getItem(VIEW_KEY) || "null");
  } catch {
    return null;
  }
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  $("#themePillIcon").textContent = state.theme === "dark" ? "☀" : "☾";
  $("#themePillText").textContent = state.theme === "dark" ? "Claro" : "Oscuro";
  $("#themeToggle").textContent = state.theme === "dark" ? "☀" : "☾";
  localStorage.setItem(THEME_KEY, state.theme);
  broadcastTheme();
}

function themePayload() {
  const styles = getComputedStyle(document.documentElement);
  const names = ["--bg", "--surface", "--surface-2", "--surface-3", "--text", "--muted", "--border", "--primary", "--primary-2", "--primary-soft", "--danger"];
  return Object.fromEntries(names.map((name) => [name, styles.getPropertyValue(name).trim()]));
}

function broadcastTheme() {
  const frame = $("#sectionFrame");
  if (!frame?.contentWindow) return;
  frame.contentWindow.postMessage({ type: "INTERCOL_THEME", theme: state.theme, variables: themePayload() }, "*");
}

function isSystemAdminAccount(user = state.currentUser) {
  return user?.uid === "INJQ1NtkRwRbxfLN2XCwF22flyu2" || String(user?.email || "").toLowerCase() === "jeblaje@intercol-784d9.firebaseapp.com";
}

function canViewSection(sectionId) {
  const section = state.sections.find(item => item.id === sectionId);
  if (!section) return false;
  if (section.inheritsPermissionsFrom) return canViewSection(section.inheritsPermissionsFrom);
  if (sectionId === "clientes") return Boolean(state.currentUser && state.advisorProfile);
  if (section.sharedWithAllAdvisors) return Boolean(state.currentUser && state.advisorProfile);
  if (!section.requiresAuth || state.systemAdmin || state.advisorProfile?.rol === "administrador") return true;
  return Boolean(state.currentUser && state.advisorProfile && state.sectionPermissions?.[sectionId]?.ver === true);
}

function renderSidebar() {
  const startClientProcess = $("#startClientProcess");
  if (startClientProcess) startClientProcess.hidden = !(state.currentUser && state.advisorProfile);
  const publicList = $("#sectionList");
  const protectedList = $("#protectedSectionList");
  const personalList = $("#personalNavList");
  const empty = $("#emptySections");
  publicList.replaceChildren();
  protectedList.replaceChildren();
  personalList.querySelectorAll(".section-nav-item[data-section-id]").forEach(item => item.remove());
  const visibleSections = state.sections.filter(section => !section.hideFromLists && section.id !== "acceso" && canViewSection(section.id));
  const publicSections = visibleSections.filter(section => !section.requiresAuth);
  const protectedSections = visibleSections.filter(section => section.requiresAuth && section.sidebarGroup !== "personal");
  const personalSections = visibleSections.filter(section => section.requiresAuth && section.sidebarGroup === "personal");
  const protectedHeading = protectedList.closest(".protected-section-group")?.querySelector(".section-heading");
  const personalGroup = $("#personalNavGroup");
  const showPersonalGroup = Boolean(state.currentUser && state.advisorProfile && personalSections.length);
  if (personalGroup) personalGroup.hidden = !showPersonalGroup;
  if (protectedHeading) protectedHeading.hidden = protectedSections.length === 0 && !showPersonalGroup;
  empty.classList.toggle("hidden", publicSections.length > 0 || state.chatAccess);
  const appendSection = (section, list, index) => {
    const item = document.createElement("button");
    const active = state.activeView === "section" && state.activeSectionId === section.id;
    item.type = "button";
    item.className = `nav-item section-nav-item ${active ? "active" : ""}`;
    item.innerHTML = `<span class="nav-icon">${escapeHtml(section.icon || String(index + 1))}</span><span>${escapeHtml(section.name)}</span>`;
    item.addEventListener("click", () => openSection(section.id));
    list.appendChild(item);
  };
  publicSections.forEach((section, index) => appendSection(section, publicList, index));
  protectedSections.forEach((section, index) => appendSection(section, protectedList, index));
  personalSections.forEach((section, index) => {
    const item = document.createElement("button");
    const active = state.activeView === "section" && state.activeSectionId === section.id;
    item.type = "button"; item.dataset.sectionId = section.id;
    item.className = `nav-item section-nav-item personal-link ${active ? "active" : ""}`;
    item.innerHTML = `<span class="nav-icon">${escapeHtml(section.icon || String(index + 1))}</span><span>${escapeHtml(section.name)}</span>`;
    item.addEventListener("click", () => openSection(section.id));
    personalList.prepend(item);
  });
  const account = $("#accountArea");
  const chatLink = $("#chatNavLink");
  if (chatLink) {
    chatLink.hidden = !state.chatAccess;
    const unreadBadge = $("#chatUnreadBadge");
    if (unreadBadge) {
      const count = state.chatUnreadCount || 0;
      unreadBadge.hidden = count === 0;
      unreadBadge.textContent = count > 9 ? "9+" : String(count);
      unreadBadge.setAttribute("aria-label", `${count} ${count === 1 ? "mensaje nuevo" : "mensajes nuevos"}`);
      chatLink.classList.toggle("has-unread", count > 0);
    }
    if (!chatLink.dataset.bound) {
      chatLink.dataset.bound = "true";
      chatLink.addEventListener("click", event => {
        event.preventDefault();
        window.location.href = chatLink.href;
      });
    }
  }
  const workspaceRole = $("#workspaceRole");
  if (workspaceRole) workspaceRole.textContent = state.currentUser ? (state.workspaceRole || "Asesor") : "INTERCOL";
  if (workspaceRole) {
    const canOpenAdminPanel = state.adminPanelAccess;
    workspaceRole.classList.toggle("is-admin", canOpenAdminPanel);
    workspaceRole.setAttribute("aria-disabled", String(!canOpenAdminPanel));
    workspaceRole.tabIndex = canOpenAdminPanel ? 0 : -1;
    if (canOpenAdminPanel) workspaceRole.href = "admin/index.html";
    else workspaceRole.removeAttribute("href");
  }
  if (account) {
    account.replaceChildren();
    const button = document.createElement("button");
    button.type = "button";
    button.className = "account-nav-button" + (state.currentUser ? " is-signed-in" : "");
    if (state.currentUser) {
      const advisorName = state.advisorProfile?.asesor || state.currentUser.displayName || "Cuenta";
      const username = state.advisorProfile?.usuario || state.currentUser.email?.split("@")[0] || "";
      button.innerHTML = `<span class="account-avatar">${escapeHtml(advisorName.slice(0, 2).toUpperCase())}</span><span class="account-copy"><strong>${escapeHtml(advisorName)}</strong><small>Cerrar sesión · ${escapeHtml(username)}</small></span>`;
      button.addEventListener("click", async () => { try { await window.INTERCOL_FIREBASE?.signOutAdvisor(); } catch (error) { console.error(error); } });
      button.title = "Cerrar sesión";
    } else {
      button.innerHTML = '<span class="account-avatar">♙</span><span class="account-copy"><strong>Iniciar sesión</strong><small>o registrarse</small></span>';
      button.addEventListener("click", () => openSection("acceso"));
    }
    account.appendChild(button);
  }
}

function syncSidebarMenu() {
  const sidebar = $("#sidebar");
  const open = window.innerWidth <= 980 && sidebar.classList.contains("open");
  const toggle = $("#menuToggle");
  toggle.textContent = open ? "×" : "☰";
  toggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  toggle.setAttribute("aria-expanded", String(open));
  $("#sidebarBackdrop").classList.toggle("is-visible", open);
}
function closeSidebar() {
  $("#sidebar").classList.remove("open");
  syncSidebarMenu();
}
function toggleSidebar() {
  if (window.innerWidth > 980) return;
  $("#sidebar").classList.toggle("open");
  syncSidebarMenu();
}

function setView(view) {
  state.activeView = view;
  state.activeSectionId = null;
  $("#pageDescription").hidden = true;
  $("#topbarBackToSections").hidden = true;
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === view));

  if (view === "dashboard") {
    $("#pageEyebrow").textContent = "ESPACIO DE TRABAJO";
    $("#pageTitle").textContent = "Dashboard";
    renderDashboard();
  } else if (view === "sections") {
    $("#pageEyebrow").textContent = "MÓDULOS";
    $("#pageTitle").textContent = "Secciones";
    renderSections();
  } else {
    $("#pageEyebrow").textContent = "PREFERENCIAS";
    $("#pageTitle").textContent = "Configuración";
    renderSettings();
  }
  renderSidebar();
  saveCurrentView();
  if (window.innerWidth <= 980) closeSidebar();
}

function renderDashboard() {
  content.innerHTML = `
    <section class="dashboard-split" aria-label="Panel del dashboard">
      <section class="panel dashboard-teams">
        <div class="panel-header"><div><h3>Equipos y contactos</h3><span class="team-updated-at" id="supportConfigUpdatedAt" role="status" aria-live="polite">Actualización: consultando…</span></div><button class="secondary-button" id="editSupportConfig" type="button">Editar</button></div>
        <div class="team-dashboard-body" id="dashboardTeams" aria-live="polite"></div>
      </section>
      <section class="panel dashboard-messages">
        <div class="panel-header"><div><h3>Mensajes temporales</h3><span id="dashboardMessageCount">Mensajes que siguen vigentes</span></div><button class="secondary-button" id="manageTemporaryMessages" type="button">Administrar</button></div>
        <div class="dashboard-message-list" id="dashboardMessageList" aria-live="polite"></div>
      </section>
    </section>
  `;
  renderSupportConfigUpdatedAt();
  $("#editSupportConfig").addEventListener("click", () => setView("settings"));
  $("#manageTemporaryMessages").addEventListener("click", () => openSection("mensajes-temporales"));
  renderDashboardTeams();
  renderDashboardMessages();
}

function closeClientProcessDialog() { document.querySelector("#clientProcessDialog")?.remove(); }
function openClientProcessDialog(client = null) {
  if (!state.currentUser || !state.advisorProfile) { state.pendingSectionId = "clientes"; openSection("acceso"); return; }
  closeClientProcessDialog();
  const dialog = document.createElement("dialog");
  dialog.id = "clientProcessDialog";
  dialog.className = "client-process-dialog";
  dialog.innerHTML = `<div class="client-process-dialog-card"><header><div><span class="eyebrow">NUEVO PROCESO</span><h2>Buscar cliente</h2><p>Con la cédula abrimos su ficha o creamos una nueva.</p></div><button class="dialog-close" type="button" aria-label="Cerrar">×</button></header><form id="clientLookupForm"><label for="clientLookupId">Cédula</label><div class="client-lookup-row"><input id="clientLookupId" inputmode="numeric" autocomplete="off" placeholder="Escribe la cédula" required><button class="secondary-button" type="submit">Buscar</button></div></form><p id="clientLookupStatus" class="inline-status" role="status" aria-live="polite"></p><section id="clientLookupResult" class="client-lookup-result" hidden></section><section id="clientCreateForm" class="client-create-form" hidden><label for="newClientName">Nombre del cliente</label><input id="newClientName" autocomplete="name" placeholder="Nombre completo" required><button class="primary-button" id="createClientAndContinue" type="button">Crear cliente y continuar</button></section><section id="processTypePicker" class="process-type-picker" hidden><h3 id="processTypeHeading">Selecciona el proceso</h3><div class="process-type-options"><button type="button" data-process-type="reconexion">Reconexión</button><button type="button" data-process-type="reconexion-cliente-cancelado">Reconexión cliente cancelado</button><button type="button" data-process-type="abono">Abono</button><button type="button" data-process-type="cambio-fecha-pago">Cambio de fecha de pago</button><button type="button" data-process-type="cambio-plan">Cambio de plan</button></div><p id="processStartStatus" class="inline-status" role="status" aria-live="polite"></p></section></div>`;
  document.body.append(dialog);
  const lookupForm = dialog.querySelector("#clientLookupForm");
  const status = dialog.querySelector("#clientLookupStatus");
  const result = dialog.querySelector("#clientLookupResult");
  const createForm = dialog.querySelector("#clientCreateForm");
  const picker = dialog.querySelector("#processTypePicker");
  let selectedClient = client;
  const startProcess = async type => {
    if (!selectedClient) return;
    const processStatus = dialog.querySelector("#processStartStatus");
    processStatus.textContent = "Guardando proceso…";
    dialog.querySelectorAll("[data-process-type]").forEach(button => { button.disabled = true; });
    try {
      const firebase = window.INTERCOL_FIREBASE;
      const reconexionClienteCancelado = type === "reconexion-cliente-cancelado";
      const processType = reconexionClienteCancelado ? "reconexion" : type;
      await firebase.createClientProcess({ client: selectedClient, type: processType, reconexionClienteCancelado, user: { uid: state.currentUser.uid, nombre: state.advisorProfile.asesor || state.advisorProfile.usuario || state.currentUser.displayName || "Asesor" } });
      state.pendingClientId = selectedClient.id;
      state.pendingClientProcessType = processType;
      closeClientProcessDialog();
      openSection("clientes");
    } catch (error) {
      processStatus.textContent = error?.code === "permission-denied" ? "Firebase todavía no permite iniciar este proceso. Publica en intercol-784d9 las reglas actualizadas del archivo firestore.rules (incluyen Abono)." : `No se pudo iniciar el proceso: ${error?.message || "Revisa la conexión."}`;
      dialog.querySelectorAll("[data-process-type]").forEach(button => { button.disabled = false; });
    }
  };
  const showClient = match => {
    selectedClient = match;
    result.hidden = false;
    createForm.hidden = true;
    picker.hidden = true;
    result.innerHTML = `<div class="client-match"><span class="client-match-check">✓</span><div><strong>${escapeHtml(match.nombre)}</strong><span>Cédula: ${escapeHtml(match.cedula)}</span></div></div><button id="continueClientProcess" class="primary-button" type="button">Iniciar proceso para este cliente</button>`;
    result.querySelector("#continueClientProcess").addEventListener("click", () => { result.hidden = true; picker.hidden = false; dialog.querySelector("#processTypeHeading").textContent = `Proceso para ${match.nombre}`; });
    status.textContent = "Cliente encontrado.";
  };
  dialog.querySelector(".dialog-close").addEventListener("click", closeClientProcessDialog);
  lookupForm.addEventListener("submit", async event => {
    event.preventDefault();
    const cedula = dialog.querySelector("#clientLookupId").value.trim();
    if (!cedula) return;
    status.textContent = "Buscando cliente…";
    result.hidden = true; createForm.hidden = true; picker.hidden = true;
    try {
      const match = await window.INTERCOL_FIREBASE.findClientByCedula(cedula);
      if (match) showClient(match);
      else {
        selectedClient = null;
        createForm.hidden = false;
        status.textContent = "No encontramos un cliente con esa cédula. Créalo con su nombre y cédula para continuar.";
        dialog.querySelector("#newClientName").focus();
      }
    } catch (error) {
      status.textContent = error?.code === "permission-denied" ? "Firebase todavía no autoriza Clientes. Publica en intercol-784d9 las reglas actuales de firestore.rules." : "No se pudo buscar. Revisa tu conexión e inténtalo otra vez.";
    }
  });
  dialog.querySelector("#createClientAndContinue").addEventListener("click", async event => {
    const button = event.currentTarget;
    const nombre = dialog.querySelector("#newClientName").value.trim();
    const cedula = dialog.querySelector("#clientLookupId").value.trim();
    if (!nombre || !cedula) { status.textContent = "Escribe el nombre y la cédula para crear el cliente."; return; }
    button.disabled = true; status.textContent = "Creando cliente…";
    try {
      const firebase = window.INTERCOL_FIREBASE;
      const existing = await firebase.findClientByCedula(cedula);
      if (existing) { showClient(existing); return; }
      const reference = await firebase.createClient({ nombre, cedula, user: { uid: state.currentUser.uid, nombre: state.advisorProfile.asesor || state.advisorProfile.usuario || state.currentUser.displayName || "Asesor" } });
      selectedClient = { id: reference.id, nombre, cedula };
      createForm.hidden = true; result.hidden = false;
      result.innerHTML = `<div class="client-match"><span class="client-match-check">✓</span><div><strong>${escapeHtml(nombre)}</strong><span>Cédula: ${escapeHtml(cedula)} · Cliente creado</span></div></div>`;
      picker.hidden = false; dialog.querySelector("#processTypeHeading").textContent = `Iniciar proceso para ${nombre}`; status.textContent = "Cliente creado. Elige el proceso para continuar.";
    } catch (error) {
      status.textContent = error?.code === "permission-denied" ? "Firebase todavía no autoriza crear clientes. Publica en intercol-784d9 las reglas actuales de firestore.rules." : `No se pudo crear el cliente: ${error?.message || "Revisa la conexión."}`;
    } finally { button.disabled = false; }
  });
  dialog.querySelectorAll("[data-process-type]").forEach(button => button.addEventListener("click", () => startProcess(button.dataset.processType)));
  if (client) {
    dialog.querySelector("#clientLookupId").value = client.cedula;
    showClient(client);
  }
  dialog.addEventListener("click", event => { if (event.target === dialog) closeClientProcessDialog(); });
  dialog.showModal();
  if (!client) dialog.querySelector("#clientLookupId").focus();
}

function renderSupportConfigUpdatedAt() {
  const badge = $("#supportConfigUpdatedAt");
  if (!badge) return;
  const raw = state.supportConfig?.actualizadoEn;
  const updatedAt = raw?.toDate instanceof Function ? raw.toDate() : raw instanceof Date ? raw : raw ? new Date(raw) : null;
  badge.classList.remove("is-fresh", "is-aging", "is-stale", "is-unknown");
  if (!updatedAt || Number.isNaN(updatedAt.getTime())) {
    badge.classList.add("is-unknown");
    badge.textContent = "Actualización: sin registro";
    badge.title = "Esta configuración todavía no tiene una fecha de actualización guardada.";
    return;
  }
  const ageHours = Math.max(0, Date.now() - updatedAt.getTime()) / 36e5;
  const freshness = ageHours < 24 ? "is-fresh" : ageHours < 168 ? "is-aging" : "is-stale";
  badge.classList.add(freshness);
  badge.textContent = `Actualizado: ${new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" }).format(updatedAt)}`;
  badge.title = ageHours < 24 ? "Los equipos y contactos se guardaron hace menos de 24 horas." : ageHours < 168 ? "Los equipos y contactos se guardaron hace menos de 7 días." : "Los equipos y contactos llevan más de 7 días sin cambios.";
}

const teamConfigFields = [
  ["soporte.arriba", "Arriba", "soporte"], ["soporte.abajo", "Abajo", "soporte"],
  ["soporte.sanJuan", "San Juan", "soporte"], ["soporte.riohacha", "Riohacha", "soporte"],
  ["ventas.valledupar", "Quién envía Valledupar", "ventas"], ["ventas.pueblos", "Quién envía pueblos", "ventas"]
];
function supportGroupValues(path) {
  const [group, key] = path.split(".");
  const value = state.supportConfig?.[group]?.[key];
  return Array.isArray(value) ? value : [];
}
function renderDashboardTeams() {
  const host = $("#dashboardTeams");
  if (!host) return;
  host.replaceChildren();
  if (state.supportConfigError) {
    const error = document.createElement("p"); error.className = "dashboard-message-empty"; error.textContent = state.supportConfigError; host.append(error); return;
  }
  const groups = [
    { title: "Técnicos de soporte", items: teamConfigFields.filter(item => item[2] === "soporte") },
    { title: "Ventas", items: teamConfigFields.filter(item => item[2] === "ventas") }
  ];
  groups.forEach(group => {
    const section = document.createElement("section"); section.className = "team-dashboard-group";
    const title = document.createElement("h4"); title.textContent = group.title; section.append(title);
    group.items.forEach(([path, label]) => {
      const row = document.createElement("div"); row.className = "team-dashboard-row";
      const name = document.createElement("strong"); name.textContent = label;
      const values = document.createElement("div"); values.className = "team-dashboard-values";
      const people = supportGroupValues(path);
      values.textContent = people.length ? people.join(" · ") : "Sin asignar";
      row.append(name, values); section.append(row);
    });
    host.append(section);
  });
}

function populateSupportConfigForm() {
  const form = $("#supportConfigForm");
  if (!form || form.dataset.dirty === "true") return;
  teamConfigFields.forEach(([path]) => {
    const field = form.elements[path];
    if (field) field.value = supportGroupValues(path).join("\n");
  });
}

function readTemporaryMessages() {
  return state.temporaryMessages;
}

function renderDashboardMessages() {
  const list = $("#dashboardMessageList");
  if (!list) return;
  const now = Date.now();
  const active = readTemporaryMessages().filter(message => Date.parse(message.expiresAt) > now);
  $("#dashboardMessageCount").textContent = `${active.length} mensaje${active.length === 1 ? " vigente" : "s vigentes"}`;
  list.replaceChildren();
  if (!active.length) {
    const empty = document.createElement("p");
    empty.className = "dashboard-message-empty";
    empty.textContent = state.temporaryMessagesError || "No hay mensajes vigentes. Puedes crear uno desde Administrar.";
    list.appendChild(empty);
    return;
  }
  active.sort((a, b) => (Date.parse(b.createdAt) || Date.parse(b.expiresAt) || 0) - (Date.parse(a.createdAt) || Date.parse(a.expiresAt) || 0)).forEach(message => {
    const card = document.createElement("article");
    card.className = "dashboard-message";
    const messageHeader = document.createElement("div");
    messageHeader.className = "dashboard-message-header";
    const content = document.createElement("div");
    content.className = "dashboard-message-content";
    if (message.title?.trim()) {
      const title = document.createElement("h4");
      title.className = "dashboard-message-title";
      title.textContent = message.title.trim();
      content.appendChild(title);
    }
    const body = document.createElement("p");
    body.textContent = message.text;
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "dashboard-copy-button";
    copy.title = "Copiar mensaje";
    copy.setAttribute("aria-label", "Copiar mensaje");
    copy.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path></svg>';
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(message.text);
        copy.title = "Mensaje copiado";
        copy.setAttribute("aria-label", "Mensaje copiado");
        copy.classList.add("copied");
        window.setTimeout(() => { copy.title = "Copiar mensaje"; copy.setAttribute("aria-label", "Copiar mensaje"); copy.classList.remove("copied"); }, 1500);
      } catch { copy.title = "No se pudo copiar"; copy.setAttribute("aria-label", "No se pudo copiar"); }
    });
    const expiry = document.createElement("time");
    expiry.dateTime = message.expiresAt;
    expiry.textContent = `Vence: ${new Date(message.expiresAt).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}`;
    content.appendChild(body);
    messageHeader.append(content, copy);
    card.append(messageHeader);
    if (message.advisor?.trim()) {
      const advisor = document.createElement("div");
      advisor.className = "dashboard-message-advisor";
      advisor.textContent = `Asesor: ${message.advisor.trim()}`;
      card.append(advisor);
    }
    card.append(expiry);
    list.appendChild(card);
  });
}
function renderSections() {
  const availableSections = state.sections.filter(section => !section.hideFromLists && !section.requiresAuth);
  content.innerHTML = `
    <section class="hero">
      <div><span class="eyebrow">MÓDULOS INDEPENDIENTES</span><h2>Secciones de INTERCOL.</h2><p>Cada sección tiene su propio <strong>index.html</strong>, <strong>style.css</strong> y <strong>script.js</strong>. El dashboard solamente las carga.</p></div>
    </section>
    <section class="panel"><div class="panel-header"><div><h3>${availableSections.length} sección${availableSections.length === 1 ? "" : "es"}</h3><span>Selecciona una para abrirla</span></div></div><div class="panel-body quick-grid" id="sectionsGrid"></div></section>
  `;
  const grid = $("#sectionsGrid");
  grid.innerHTML = availableSections.length ? availableSections.map((section, index) => `
    <button class="quick-action" data-open-section="${escapeHtml(section.id)}"><span class="quick-icon">${escapeHtml(section.icon || String(index + 1))}</span><span><strong>${escapeHtml(section.name)}</strong><span>${escapeHtml(section.description || "Sin descripción")}</span></span></button>
  `).join("") : `<div class="placeholder" style="grid-column:1/-1"><div><strong>No hay secciones.</strong><p>Agrega una entrada en secciones/registry.js.</p></div></div>`;
  grid.querySelectorAll("[data-open-section]").forEach((button) => button.addEventListener("click", () => openSection(button.dataset.openSection)));
}

function renderSettings() {
  content.innerHTML = `
    <section class="hero"><div><span class="eyebrow">PREFERENCIAS</span><h2>Configuración global.</h2><p>El tema se controla desde el dashboard y se comunica a las secciones abiertas. Así cada herramienta puede conservar su diseño propio sin perder coherencia visual.</p></div></section>
    <section class="panel"><div class="panel-header"><div><h3>Apariencia</h3><span>Aplicada al dashboard y a las secciones</span></div></div><div class="panel-body settings-list">
      <div class="setting-row"><div><strong>Tema oscuro</strong><p>Cambia colores, superficies y textos de toda la experiencia.</p></div><button class="toggle ${state.theme === "dark" ? "on" : ""}" id="settingsTheme" aria-label="Alternar tema"></button></div>
      <div class="setting-row"><div><strong>Arquitectura por secciones</strong><p>El dashboard no contiene el HTML interno de las herramientas.</p></div><span class="session-badge">Activo</span></div>
    </div></section>
    ${state.currentUser ? `<section class="panel"><div class="panel-header"><div><h3>Seguridad de la cuenta</h3><span>Usa un correo real para recuperar el acceso.</span></div></div><div class="panel-body settings-list"><form id="recoveryEmailForm" class="account-security-form"><label for="accountRecoveryEmail">Correo de recuperación</label><div class="security-input-row"><input id="accountRecoveryEmail" name="email" type="email" value="${escapeAttribute(state.currentUser.email?.endsWith("@intercol-784d9.firebaseapp.com") ? "" : state.currentUser.email || "")}" placeholder="nombre@correo.com" autocomplete="email" required><button class="secondary-button" type="submit">Guardar correo</button></div><small id="recoveryEmailStatus" class="inline-status" role="status"></small></form><form id="changePasswordForm" class="account-security-form"><strong>Cambiar contraseña</strong><div class="security-input-row"><input name="currentPassword" type="password" placeholder="Contraseña actual" autocomplete="current-password" required><input name="newPassword" type="password" placeholder="Nueva contraseña (mín. 6 caracteres)" autocomplete="new-password" minlength="6" required><input name="confirmPassword" type="password" placeholder="Repite la contraseña nueva" autocomplete="new-password" minlength="6" required><button class="secondary-button" type="submit">Cambiar contraseña</button></div><small id="changePasswordStatus" class="inline-status" role="status"></small></form></div></section>` : ""}
    <section class="panel settings-team-panel"><div class="panel-header"><div><h3>Equipos y contactos</h3><span>Lista compartida que también aparece en el dashboard. No requiere iniciar sesión.</span></div></div>
      <form class="panel-body support-config-form" id="supportConfigForm">
        <fieldset class="support-config-group"><legend>Técnicos de soporte</legend><div class="support-config-grid">
          ${teamConfigFields.filter(item => item[2] === "soporte").map(([path, label]) => `<label>${escapeHtml(label)}<textarea name="${escapeAttribute(path)}" rows="3" placeholder="Un técnico por línea"></textarea></label>`).join("")}
        </div></fieldset>
        <fieldset class="support-config-group"><legend>Ventas</legend><div class="support-config-grid support-sales-grid">
          ${teamConfigFields.filter(item => item[2] === "ventas").map(([path, label]) => `<label>${escapeHtml(label)}<textarea name="${escapeAttribute(path)}" rows="3" placeholder="Un nombre por línea"></textarea></label>`).join("")}
        </div></fieldset>
        <div class="support-config-actions"><p id="supportConfigStatus" role="status" aria-live="polite"></p><button class="primary-button" id="saveSupportConfig" type="submit">Guardar configuración</button></div>
      </form>
    </section>
    ${state.currentUser && (state.systemAdmin || state.advisorProfile?.rol === "administrador") ? `<section class="panel settings-team-panel"><div class="panel-header"><div><h3>Zonas y reajustes</h3><span>Solo administradores pueden crear o modificar zonas. Escribe una por línea: nombre | valor. Los demás asesores podrán seleccionarlas en la ficha del cliente y los procesos.</span></div></div><form class="panel-body" id="adjustmentZonesForm"><label class="account-security-form">Zonas de reajuste<textarea id="adjustmentZonesInput" rows="8" placeholder="Valledupar | 15000&#10;Pueblo Bello | 20000&#10;Riohacha | 15000"></textarea></label><small id="adjustmentZonesStatus" class="inline-status" role="status">${escapeHtml(state.adjustmentZonesError)}</small><div class="support-config-actions"><p></p><button class="primary-button" id="saveAdjustmentZones" type="submit">Guardar zonas</button></div></form></section>` : ""}
  `;
  populateSupportConfigForm();
  $("#supportConfigForm").addEventListener("input", event => { event.currentTarget.dataset.dirty = "true"; });
  $("#supportConfigForm").addEventListener("submit", saveSupportConfig);
  const zonesForm = $("#adjustmentZonesForm");
  if (zonesForm) {
    populateAdjustmentZonesForm();
    zonesForm.addEventListener("input", () => { zonesForm.dataset.dirty = "true"; });
    zonesForm.addEventListener("submit", saveAdjustmentZones);
  }
  $("#settingsTheme").addEventListener("click", toggleTheme);
  $("#recoveryEmailForm")?.addEventListener("submit", saveRecoveryEmail);
  $("#changePasswordForm")?.addEventListener("submit", changeAccountPassword);
}

function populateAdjustmentZonesForm() {
  const form = $("#adjustmentZonesForm");
  const field = $("#adjustmentZonesInput");
  if (!form || !field || form.dataset.dirty === "true") return;
  field.value = state.adjustmentZones.map(zone => `${zone.nombre} | ${zone.valor}`).join("\n");
}

async function saveAdjustmentZones(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("#saveAdjustmentZones");
  const status = $("#adjustmentZonesStatus");
  const zones = $("#adjustmentZonesInput").value.split(/\r?\n/).map(line => {
    const [nombre, rawValue] = line.split("|");
    return { nombre: String(nombre || "").trim(), valor: Number(String(rawValue || "").replace(/[^0-9]/g, "")) };
  }).filter(zone => zone.nombre && Number.isFinite(zone.valor) && zone.valor > 0);
  const rawLines = $("#adjustmentZonesInput").value.split(/\r?\n/).filter(line => line.trim());
  if (!zones.length) { status.textContent = "Agrega al menos una zona con un valor mayor que $0."; return; }
  if (zones.length !== rawLines.length) { status.textContent = "Cada línea debe tener el formato Nombre de zona | valor (por ejemplo, Valledupar | 15000)."; return; }
  if (new Set(zones.map(zone => zone.nombre.toLocaleLowerCase("es"))).size !== zones.length) { status.textContent = "Cada zona debe aparecer una sola vez."; return; }
  button.disabled = true; button.textContent = "Guardando…"; status.textContent = "Guardando catálogo de zonas…";
  try {
    await window.INTERCOL_FIREBASE.saveAdjustmentZones(zones);
    state.adjustmentZones = zones; form.dataset.dirty = "false";
    status.textContent = "Zonas guardadas. El reajuste se calculará automáticamente en los procesos.";
  } catch (error) {
    console.error("No se pudieron guardar las zonas de reajuste:", error);
    status.textContent = error?.code === "permission-denied" ? "Firebase rechazó el cambio. Publica las reglas actualizadas de zonasReajuste." : `No se pudieron guardar las zonas (${error?.code || "error"}).`;
  } finally { button.disabled = false; button.textContent = "Guardar zonas"; }
}

async function saveRecoveryEmail(event) {
  event.preventDefault(); const form = event.currentTarget; const button = form.querySelector("button"); const status = $("#recoveryEmailStatus"); const firebase = window.INTERCOL_FIREBASE;
  button.disabled = true; status.textContent = "Actualizando correo…";
  try {
    const result = await firebase.setAdvisorRecoveryEmail(form.elements.email.value);
    const email = result.email;
    if (result.verificationRequired) {
      status.textContent = `Enviamos un enlace de verificación a ${email}. Ábrelo para cambiar el correo y luego inicia sesión con la nueva dirección.`;
    } else {
      state.currentUser.email = email; state.advisorProfile = { ...(state.advisorProfile || {}), email, correoRecuperacion: email };
      status.textContent = "Este correo ya está asociado a tu cuenta y quedó guardado para la recuperación.";
    }
  } catch (error) {
    console.error("No se pudo actualizar el correo de recuperación:", error);
    status.textContent = error.code === "auth/requires-recent-login" ? "Por seguridad, cierra sesión e inicia nuevamente antes de cambiar el correo." : error.code === "auth/email-already-in-use" ? "Ese correo ya está asociado a otra cuenta." : error.code === "permission-denied" ? "Firebase bloqueó guardar el correo en el perfil. Publica las reglas actualizadas." : error.message || "No se pudo actualizar el correo.";
  } finally { button.disabled = false; }
}

async function changeAccountPassword(event) {
  event.preventDefault(); const form = event.currentTarget; const button = form.querySelector("button"); const status = $("#changePasswordStatus"); const currentPassword = form.elements.currentPassword.value; const newPassword = form.elements.newPassword.value;
  if (newPassword !== form.elements.confirmPassword.value) { status.textContent = "Las contraseñas nuevas no coinciden."; return; }
  button.disabled = true; status.textContent = "Actualizando contraseña…";
  try { await window.INTERCOL_FIREBASE.changeAdvisorPassword({ currentPassword, newPassword }); form.reset(); status.textContent = "Contraseña actualizada."; }
  catch (error) { console.error("No se pudo cambiar la contraseña:", error); status.textContent = error.code === "auth/wrong-password" || error.code === "auth/invalid-credential" ? "La contraseña actual no es correcta." : error.code === "auth/weak-password" ? "La contraseña nueva debe tener al menos 6 caracteres." : error.message || "No se pudo cambiar la contraseña."; }
  finally { button.disabled = false; }
}

async function saveSupportConfig(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const firebase = window.INTERCOL_FIREBASE;
  const status = $("#supportConfigStatus");
  const button = $("#saveSupportConfig");
  if (!firebase?.savePublicSupportConfig) { status.textContent = "Firebase no está listo. Recarga la página e inténtalo de nuevo."; return; }
  const lines = path => String(form.elements[path].value || "").split(/[\n,]+/).map(value => value.trim()).filter(Boolean);
  const value = { soporte: {}, ventas: {} };
  teamConfigFields.forEach(([path]) => { const [group, key] = path.split("."); value[group][key] = lines(path); });
  button.disabled = true; button.textContent = "Guardando…"; status.textContent = "Guardando cambios compartidos…";
  try {
    await firebase.savePublicSupportConfig(value);
    state.supportConfig = { ...value, actualizadoEn: new Date() };
    form.dataset.dirty = "false";
    status.textContent = "Configuración guardada. Ya aparece en el dashboard para todos.";
    renderSupportConfigUpdatedAt();
  } catch (error) {
    console.error("No se pudo guardar la configuración de equipos:", error);
    status.textContent = error?.code === "permission-denied"
      ? "Firestore rechazó los cambios. Publica las reglas actualizadas de configuracionPublica en Firebase Console."
      : `No se pudo guardar (${error?.code || "error"}): ${error?.message || "Revisa la conexión."}`;
  } finally { button.disabled = false; button.textContent = "Guardar configuración"; }
}

function openSection(id) {
  $("#pageDescription").hidden = true;
  $("#topbarBackToSections").hidden = true;
  let section = state.sections.find((item) => item.id === id);
  if (!section) return;
  if ((section.requiresAuth || section.id === "clientes") && (!state.currentUser || !state.advisorProfile)) {
    state.pendingSectionId = id;
    section = state.sections.find(item => item.id === "acceso");
    if (!section) { setView("dashboard"); return; }
    id = section.id;
  }
  if (!canViewSection(id)) {
    state.activeSectionId = null;
    state.activeView = "permission-denied";
    $("#pageEyebrow").textContent = "ACCESO RESTRINGIDO";
    $("#pageTitle").textContent = section.name;
    content.innerHTML = `<section class="panel" style="max-width:640px;margin:32px auto;padding:28px"><span class="eyebrow">PERMISOS DE ASESOR</span><h2 style="margin:8px 0">No tienes acceso a esta sección</h2><p style="color:var(--muted)">Solicita al administrador que habilite el permiso para ${escapeHtml(section.name)}.</p><button class="primary-button" id="returnDashboard">Ir al dashboard</button></section>`;
    $("#returnDashboard").addEventListener("click", () => setView("dashboard"));
    saveCurrentView();
    renderSidebar();
    return;
  }
  state.activeSectionId = section.id;
  state.activeView = "section";
  id = section.id;
  saveCurrentView();
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.remove("active"));
  $("#pageEyebrow").textContent = "SECCIÓN";
  $("#pageTitle").textContent = section.name;
  $("#pageDescription").textContent = section.description || "Sección INTERCOL";
  $("#pageDescription").hidden = false;
  $("#topbarBackToSections").hidden = false;
  content.innerHTML = `
    <div class="section-frame-wrap"><iframe id="sectionFrame" title="${escapeHtml(section.name)}" src="${escapeAttribute(section.path)}" allow="clipboard-write"></iframe></div>
  `;
  $("#topbarBackToSections").onclick = () => setView("sections");
  const frame = $("#sectionFrame");
  frame.addEventListener("load", () => {
    let resizeScheduled = false;
    const resizeFrame = () => {
      if (resizeScheduled) return;
      resizeScheduled = true;
      requestAnimationFrame(() => {
        resizeScheduled = false;
      try {
        const doc = frame.contentDocument;
        if (!doc) return;
        const contentHeight = Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0);
        if (contentHeight > 0 && Math.abs(frame.getBoundingClientRect().height - contentHeight) > 2) {
          frame.style.height = `${contentHeight}px`;
        }
      } catch (error) { console.warn("No se pudo ajustar la altura de la sección:", error); }
      });
    };
    try {
      const doc = frame.contentDocument;
      const moduleRoot = doc?.body?.firstElementChild;
      const moduleHeading = moduleRoot?.querySelector(":scope > header");
      const moduleTitle = moduleHeading?.querySelector("h1");
      if (moduleTitle) {
        const titleBlock = moduleTitle.parentElement;
        titleBlock?.remove();
        if (moduleHeading && !moduleHeading.children.length && !moduleHeading.textContent.trim()) moduleHeading.remove();
      }
      if (doc && !doc.getElementById("intercol-full-width-section")) {
        const style = doc.createElement("style");
        style.id = "intercol-full-width-section";
        style.textContent = "html,body{min-height:0!important;height:auto!important;overflow-y:hidden!important;background-color:var(--bg)!important}body>:first-child{max-width:none!important;width:100%!important;margin-left:0!important;margin-right:0!important}";
        doc.head.append(style);
      }
      const observer = new ResizeObserver(resizeFrame);
      observer.observe(doc.documentElement);
      if (doc.body) observer.observe(doc.body);
      frame._sectionResizeObserver = observer;
      frame.contentWindow.addEventListener("resize", resizeFrame);
    } catch (error) { console.warn("No se pudo expandir el contenido de la sección:", error); }
    resizeFrame();
    setTimeout(resizeFrame, 150);
    setTimeout(resizeFrame, 600);
    broadcastTheme();
    frame.contentWindow.postMessage({ type: "INTERCOL_AUTH_STATE", user: state.currentUser ? { uid: state.currentUser.uid } : null, profile: state.advisorProfile, permissions: state.sectionPermissions, isAdmin: state.systemAdmin }, "*");
    if (state.activeSectionId === "notificaciones-pago" && state.pendingInvoiceId) {
      frame.contentWindow.postMessage({ type: "INTERCOL_OPEN_INVOICE", id: state.pendingInvoiceId }, "*");
      state.pendingInvoiceId = null;
    }
    if (state.activeSectionId === "notificaciones-pago" && state.pendingInvoiceDraft) {
      frame.contentWindow.postMessage({ type: "INTERCOL_PREFILL_INVOICE", ...state.pendingInvoiceDraft }, "*");
      state.pendingInvoiceDraft = null;
    }
    if (state.activeSectionId === "verificar-caja" && state.pendingVerifiedBoxEditId) {
      frame.contentWindow.postMessage({ type: "INTERCOL_EDIT_VERIFIED_BOX", id: state.pendingVerifiedBoxEditId }, "*");
      state.pendingVerifiedBoxEditId = null;
    }
    if (state.activeSectionId === "verificar-caja" && state.pendingBoxVerification) {
      frame.contentWindow.postMessage({ type: "INTERCOL_PREFILL_NEW_VERIFICATION", box: state.pendingBoxVerification }, "*");
      state.pendingBoxVerification = null;
    }
    sendPendingClientProcess(frame);
    frame.contentWindow.scrollTo(0, 0);
  });
  window.scrollTo(0, 0);
  renderSidebar();
  if (window.innerWidth <= 980) closeSidebar();
}

function sendPendingClientProcess(frame = $("#sectionFrame")) {
  if (state.activeSectionId !== "clientes" || !state.pendingClientId || !frame?.contentWindow) return;
  frame.contentWindow.postMessage({ type: "INTERCOL_OPEN_CLIENT", id: state.pendingClientId, processType: state.pendingClientProcessType }, "*");
  state.pendingClientId = null;
  state.pendingClientProcessType = "";
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  applyTheme();
  if (state.activeView === "section") {
    broadcastTheme();
  } else {
    setView(state.activeView);
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

window.addEventListener("message", (event) => {
  const frame = $("#sectionFrame");
  if (frame && event.source === frame.contentWindow && event.data?.type === "INTERCOL_REQUEST_NOTIFICATIONS") {
    const sendPermission = permission => frame.contentWindow.postMessage({ type: "INTERCOL_NOTIFICATIONS_PERMISSION", permission }, "*");
    if (!("Notification" in window)) sendPermission("unsupported");
    else Notification.requestPermission().then(permission => {
      sendPermission(permission);
      if (permission === "granted") fireInvoiceBrowserAlerts();
    }).catch(() => sendPermission("denied"));
    return;
  }
  if (frame && event.source === frame.contentWindow && event.data?.type === "INTERCOL_SECTION_RESIZE") {
    frame.style.height = `${Math.max(420, Number(event.data.height) || 0)}px`;
    return;
  }
  if (frame && event.source === frame.contentWindow && event.data?.type === "INTERCOL_REQUIRE_AUTH") {
    state.pendingSectionId = state.activeSectionId;
    openSection("acceso");
    return;
  }
  if (frame && event.source === frame.contentWindow && event.data?.type === "INTERCOL_OPEN_VERIFIED_BOXES") {
    openSection("cajas");
    return;
  }
  if (frame && event.source === frame.contentWindow && event.data?.type === "INTERCOL_EDIT_VERIFIED_BOX") {
    state.pendingVerifiedBoxEditId = String(event.data.id || "");
    openSection("verificar-caja");
    return;
  }
  if (frame && event.source === frame.contentWindow && event.data?.type === "INTERCOL_START_BOX_VERIFICATION") {
    state.pendingBoxVerification = event.data.box || null;
    openSection("verificar-caja");
    return;
  }
  if (event.source !== frame?.contentWindow) return;
  if (event.data?.type === "INTERCOL_START_CLIENT_PROCESS") {
    openClientProcessDialog(event.data.client || null);
    return;
  }
  if (event.data?.type === "INTERCOL_OPEN_INVOICE_FROM_UTILITIES") {
    const { customerName, customerId, paymentDay } = event.data;
    const reminderDate = nextInvoiceReminderDate(paymentDay);
    if (!reminderDate) {
      frame.contentWindow.postMessage({ type: "INTERCOL_INVOICE_CREATE_RESULT", ok: false, message: "El día de pago debe estar entre 1 y 31." }, "*");
      return;
    }
    state.pendingInvoiceDraft = {
      customerName: String(customerName || "").trim(),
      customerId: String(customerId || "").trim(),
      notificationDate: reminderDate.value,
      paymentDay: Number(paymentDay),
      paymentDate: reminderDate.paymentDate
    };
    if (!state.currentUser || !state.advisorProfile) {
      state.pendingSectionId = "notificaciones-pago";
      openSection("acceso");
      return;
    }
    openSection("notificaciones-pago");
    return;
  }
  if (event.data?.type === "INTERCOL_SECTION_READY") {
    broadcastTheme();
    frame.contentWindow.postMessage({ type: "INTERCOL_AUTH_STATE", user: state.currentUser ? { uid: state.currentUser.uid } : null, profile: state.advisorProfile, permissions: state.sectionPermissions, isAdmin: state.systemAdmin }, "*");
    if (state.activeSectionId === "notificaciones-pago" && state.pendingInvoiceId) {
      frame.contentWindow.postMessage({ type: "INTERCOL_OPEN_INVOICE", id: state.pendingInvoiceId }, "*");
      state.pendingInvoiceId = null;
    }
    if (state.activeSectionId === "notificaciones-pago" && state.pendingInvoiceDraft) {
      frame.contentWindow.postMessage({ type: "INTERCOL_PREFILL_INVOICE", ...state.pendingInvoiceDraft }, "*");
      state.pendingInvoiceDraft = null;
    }
    if (state.activeSectionId === "verificar-caja" && state.pendingVerifiedBoxEditId) {
      frame.contentWindow.postMessage({ type: "INTERCOL_EDIT_VERIFIED_BOX", id: state.pendingVerifiedBoxEditId }, "*");
      state.pendingVerifiedBoxEditId = null;
    }
    if (state.activeSectionId === "verificar-caja" && state.pendingBoxVerification) {
      frame.contentWindow.postMessage({ type: "INTERCOL_PREFILL_NEW_VERIFICATION", box: state.pendingBoxVerification }, "*");
      state.pendingBoxVerification = null;
    }
    sendPendingClientProcess(frame);
  }
  if (event.data?.type === "INTERCOL_CHECK_INVOICE_ALERTS") fireInvoiceBrowserAlerts();
  if (event.data?.type === "INTERCOL_AUTH_COMPLETE") refreshAdvisorState();
});

function nextInvoiceReminderDate(paymentDay) {
  const day = Number(paymentDay);
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const now = new Date();
  for (let offset = 0; offset < 15; offset += 1) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() + offset, 1, 9, 0, 0, 0);
    const paymentDate = new Date(monthStart.getFullYear(), monthStart.getMonth(), Math.min(day, new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate()), 9, 0, 0, 0);
    const reminderDate = new Date(paymentDate);
    reminderDate.setDate(reminderDate.getDate() - 10);
    if (reminderDate > now) {
      const value = new Date(reminderDate.getTime() - reminderDate.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const paymentDateValue = new Date(paymentDate.getTime() - paymentDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      return { value, paymentDate: paymentDateValue };
    }
  }
  return null;
}

let stopInvoiceNotificationSync = null;
let invoiceNotificationUid = null;
function invoiceReminderTimestamp(value) {
  const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) + "T09:00" : value;
  return new Date(dateValue).getTime();
}
function invoiceAlertStorageKey(record) { return "intercol_factura_alerta_" + state.currentUser?.uid + "_" + record.id + "_" + record.notificationDate; }
function invoiceAlertDismissKey(record) { return invoiceAlertStorageKey(record) + "_oculta"; }
function dueInvoiceNotifications() {
  const now = Date.now();
  return state.invoiceNotifications.filter(record => !record.reviewed && invoiceReminderTimestamp(record.notificationDate) <= now);
}
function formatInvoiceReminder(value) {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) + "T09:00" : value;
  return new Date(normalized).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
}
function openInvoiceVerification(id) {
  state.pendingInvoiceId = id;
  openSection("notificaciones-pago");
}
function renderInvoiceAlertHost() {
  const host = $("#invoiceAlertHost");
  if (!host) return;
  host.replaceChildren();
  const now = Date.now();
  dueInvoiceNotifications().filter(record => {
    if (localStorage.getItem(invoiceAlertDismissKey(record)) === "1") return false;
    const key = invoiceAlertStorageKey(record);
    if (!state.invoiceToastStartedAt.has(key)) state.invoiceToastStartedAt.set(key, now);
    return now - state.invoiceToastStartedAt.get(key) < 60000;
  }).forEach(record => {
    const card = document.createElement("article");
    card.className = "invoice-alert-card";
    const cardHeader = document.createElement("div");
    cardHeader.className = "invoice-alert-header";
    const heading = document.createElement("strong");
    heading.textContent = "Verifica la generación de esta factura";
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.className = "invoice-alert-dismiss";
    dismiss.textContent = "×";
    dismiss.setAttribute("aria-label", "Ocultar notificación");
    dismiss.title = "Ocultar notificación";
    dismiss.addEventListener("click", () => {
      localStorage.setItem(invoiceAlertDismissKey(record), "1");
      renderInvoiceAlertHost();
    });
    cardHeader.append(heading, dismiss);
    const details = document.createElement("p");
    details.textContent = record.customerName + " · Cédula " + record.customerId + " · " + formatInvoiceReminder(record.notificationDate);
    const actions = document.createElement("div");
    actions.className = "invoice-alert-actions";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "invoice-alert-open";
    open.textContent = "Abrir para verificar";
    open.addEventListener("click", () => openInvoiceVerification(record.id));
    const invoice = document.createElement("a");
    invoice.className = "invoice-alert-link";
    invoice.textContent = "Revisar factura";
    invoice.href = "http://wisphub.net/clientes/ver/" + encodeURIComponent(record.customerId) + "@cibercitywisp/#retab3";
    invoice.target = "_blank";
    invoice.rel = "noopener noreferrer";
    actions.append(open, invoice);
    card.append(cardHeader, details, actions);
    host.append(card);
  });
}
function fireInvoiceBrowserAlerts() {
  renderInvoiceAlertHost();
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  dueInvoiceNotifications().forEach(record => {
    const key = invoiceAlertStorageKey(record);
    if (localStorage.getItem(key) === "sent") return;
    const notification = new Notification("Verificar generación de factura", {
      body: "Comprueba si se generó la factura de " + record.customerName + " (cédula " + record.customerId + ").",
      tag: "factura-" + record.id,
      requireInteraction: false
    });
    notification.onclick = () => {
      window.focus();
      openInvoiceVerification(record.id);
      notification.close();
    };
    localStorage.setItem(key, "sent");
  });
}
function startInvoiceNotificationSync() {
  const firebase = window.INTERCOL_FIREBASE;
  const uid = state.currentUser?.uid;
  if (invoiceNotificationUid === uid && stopInvoiceNotificationSync) return;
  if (stopInvoiceNotificationSync) { stopInvoiceNotificationSync(); stopInvoiceNotificationSync = null; }
  invoiceNotificationUid = uid || null;
  state.invoiceNotifications = [];
  if (!uid || !state.advisorProfile || !firebase) { renderInvoiceAlertHost(); return; }
  stopInvoiceNotificationSync = firebase.subscribePaymentNotifications(uid, items => {
    state.invoiceNotifications = items.map(item => ({ id: item.id, customerName: String(item.nombre || ""), customerId: String(item.cedula || ""), notificationDate: String(item.fechaNotificacion || ""), reviewed: Boolean(item.revisado) }));
    fireInvoiceBrowserAlerts();
  }, error => console.error("No se pudieron revisar las alertas de facturas:", error));
}
setInterval(fireInvoiceBrowserAlerts, 15000);
let reminderSyncStop = null;
let reminderSyncUid = null;
let personalReminders = [];
let reminderAlertSignature = "";
const hiddenReminderAlerts = new Set();
function reminderAlertKey(record) {
  return "intercol_recordatorio_" + reminderSyncUid + "_" + record.id + "_" + record.fechaNotificacion;
}
function renderReminderAlerts() {
  const host = $("#reminderAlertHost");
  if (!host) return;
  const due = personalReminders.filter(record => ["pendiente", "en_progreso"].includes(record.estado) &&
    Number.isFinite(Date.parse(record.fechaNotificacion)) && Date.parse(record.fechaNotificacion) <= Date.now());
  const signature = JSON.stringify([reminderSyncUid, "Notification" in window ? Notification.permission : "", due.map(record => {
    const key = reminderAlertKey(record);
    let hidden = hiddenReminderAlerts.has(key);
    try { hidden ||= localStorage.getItem(key + "_oculto") === "1"; } catch { /* Storage may be unavailable. */ }
    return [key, record.nombre, record.destinatario, record.descripcion, hidden];
  })]);
  if (signature === reminderAlertSignature) return;
  reminderAlertSignature = signature;
  host.replaceChildren();
  due.forEach(record => {
    const key = reminderAlertKey(record);
    let dismissed = hiddenReminderAlerts.has(key);
    try { dismissed ||= localStorage.getItem(key + "_oculto") === "1"; } catch { /* Storage may be unavailable. */ }
    if (!dismissed) {
      const card = document.createElement("article"); card.className = "invoice-alert-card reminder-alert-card";
      const header = document.createElement("div"); header.className = "invoice-alert-header";
      const title = document.createElement("strong"); title.textContent = "Recordatorio pendiente";
      const close = document.createElement("button"); close.type = "button"; close.className = "invoice-alert-dismiss";
      close.textContent = "×"; close.setAttribute("aria-label", "Ocultar aviso");
      close.addEventListener("click", () => {
        hiddenReminderAlerts.add(key);
        try { localStorage.setItem(key + "_oculto", "1"); } catch { /* Keep the in-memory dismissal. */ }
        renderReminderAlerts();
      });
      header.append(title, close);
      const details = document.createElement("p");
      details.textContent = [record.nombre || record.destinatario, record.descripcion].filter(Boolean).join(" · ");
      const actions = document.createElement("div"); actions.className = "invoice-alert-actions";
      const open = document.createElement("button"); open.type = "button"; open.textContent = "Ver recordatorios";
      open.addEventListener("click", () => openSection("recordatorios"));
      actions.append(open); card.append(header, details, actions); host.append(card);
    }
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        if (localStorage.getItem(key + "_enviado") === "1") return;
        const notification = new Notification("Recordatorio de INTERCOL", { body:record.descripcion || "Tienes un seguimiento pendiente.", tag:"recordatorio-" + record.id });
        notification.onclick = () => { window.focus(); openSection("recordatorios"); notification.close(); };
        localStorage.setItem(key + "_enviado", "1");
      } catch { /* Some browsers do not support desktop notifications. */ }
    }
  });
}
function startReminderSync() {
  const firebase = window.INTERCOL_FIREBASE;
  const uid = state.advisorProfile ? state.currentUser?.uid : null;
  if (uid === reminderSyncUid && reminderSyncStop) return;
  reminderSyncStop?.(); reminderSyncStop = null; reminderSyncUid = uid || null; personalReminders = [];
  renderReminderAlerts();
  if (!uid || !firebase?.subscribeReminders) return;
  reminderSyncStop = firebase.subscribeReminders(uid, items => { personalReminders = items; renderReminderAlerts(); },
    error => console.warn("No se pudieron cargar los avisos de recordatorios:", error));
}
setInterval(renderReminderAlerts, 15000);
let stopChatUnreadSync = null;
let chatUnreadSubscriptionKey = null;
function startChatUnreadSync() {
  const firebase = window.INTERCOL_FIREBASE;
  const uid = state.currentUser?.uid || null;
  const subscriptionKey = uid && state.chatAccess ? uid : null;
  if (chatUnreadSubscriptionKey === subscriptionKey && (stopChatUnreadSync || !subscriptionKey)) return;
  if (stopChatUnreadSync) { stopChatUnreadSync(); stopChatUnreadSync = null; }
  chatUnreadSubscriptionKey = subscriptionKey;
  state.chatUnreadCount = 0;
  if (!subscriptionKey || !firebase?.subscribeChatConversations) { renderSidebar(); return; }
  stopChatUnreadSync = firebase.subscribeChatConversations(uid, items => {
    const toMillis = value => value?.toDate ? value.toDate().getTime() : (value instanceof Date ? value.getTime() : Number(value) || 0);
    state.chatUnreadCount = items.filter(item => {
      if (item.lastMessageSenderUid === uid) return false;
      return (item.lastMessageAtMs || 0) > toMillis(item.lastReadAtByUid?.[uid]);
    }).length;
    renderSidebar();
  }, error => console.warn("No se pudo actualizar el indicador de mensajes del chat:", error));
  renderSidebar();
}
let stopAuthSync = null;
async function handleAdvisorAuth(user) {
  const firebase = window.INTERCOL_FIREBASE;
  state.currentUser = user || null;
  state.advisorProfile = null;
  state.sectionPermissions = null;
  state.workspaceRole = "";
  state.adminPanelAccess = false;
  state.chatAccess = false;
  state.systemAdmin = isSystemAdminAccount(user);
  if (user) {
    try { state.advisorProfile = await firebase.getAdvisorProfile(user.uid); }
    catch (error) { console.error("No se pudo cargar el perfil del asesor:", error); }
    if (state.systemAdmin) {
      state.workspaceRole = "Administrador";
      state.adminPanelAccess = true;
      state.chatAccess = true;
    } else {
      try {
        const role = await firebase.getAdvisorRolePermissions(state.advisorProfile?.rol || "asesor");
        state.sectionPermissions = role?.permisos || {};
        state.workspaceRole = role?.nombre || state.advisorProfile?.rol || "Asesor";
        const chatPermission = role?.permisos?.chat?.acceder;
        state.chatAccess = chatPermission === true || (state.advisorProfile?.rol === "asesor" && typeof chatPermission !== "boolean");
        const panel = state.advisorProfile?.rol === "administrador"
          ? { acceder: true, dashboard: true, asesores: true, secciones: true, rolesPermisos: true }
          : role?.permisos?.panelAdmin || {};
        state.adminPanelAccess = panel.acceder === true && ["dashboard", "asesores", "secciones", "rolesPermisos"].some(key => panel[key] === true);
      } catch (error) { console.error("No se pudieron cargar los permisos del rol del asesor:", error); state.sectionPermissions = {}; }
    }
  }
  renderSidebar();
  startChatUnreadSync();
  startInvoiceNotificationSync();
  startReminderSync();
  const active = state.sections.find(item => item.id === state.activeSectionId);
  if (active && !canViewSection(active.id)) openSection(active.id);
  else if (active?.requiresAuth && (!state.currentUser || !state.advisorProfile)) openSection("acceso");
  else if (state.currentUser && state.advisorProfile && (state.pendingSectionId || state.activeSectionId === "acceso")) {
    const destination = state.pendingSectionId || "notificaciones-pago";
    state.pendingSectionId = null;
    openSection(destination);
  } else if (state.activeView === "section") {
    $("#sectionFrame")?.contentWindow?.postMessage({ type: "INTERCOL_AUTH_STATE", user: user ? { uid: user.uid } : null, profile: state.advisorProfile, permissions: state.sectionPermissions, isAdmin: state.systemAdmin }, "*");
  }
}
function refreshAdvisorState() {
  const firebase = window.INTERCOL_FIREBASE;
  if (!firebase) return;
  if (!stopAuthSync) stopAuthSync = firebase.observeAuth(user => handleAdvisorAuth(user));
  else handleAdvisorAuth(firebase.auth.currentUser);
}
window.addEventListener("intercol-firebase-ready", refreshAdvisorState);
refreshAdvisorState();
let stopTemporaryMessageSync = null;
function startTemporaryMessageSync() {
  const firebase = window.INTERCOL_FIREBASE;
  if (!firebase || stopTemporaryMessageSync) return;
  stopTemporaryMessageSync = firebase.subscribeTemporaryMessages(messages => {
    state.temporaryMessages = messages;
    state.temporaryMessagesError = "";
    if (state.activeView === "dashboard") renderDashboardMessages();
  }, error => {
    console.error("No se pudieron sincronizar los mensajes de Firestore:", error);
    state.temporaryMessagesError = error.code === "permission-denied"
      ? "Firestore no permite leer mensajes. Revisa las reglas de acceso de smsTemp."
      : "No se pudieron cargar los mensajes. Comprueba la conexión con Firebase.";
    if (state.activeView === "dashboard") renderDashboardMessages();
  });
}
window.addEventListener("intercol-firebase-ready", startTemporaryMessageSync);
startTemporaryMessageSync();

let stopSupportConfigSync = null;
let stopAdjustmentZonesSync = null;
function normalizeSupportConfig(value) {
  const groups = value?.soporte || {};
  const sales = value?.ventas || {};
  const asList = items => Array.isArray(items) ? items.map(item => String(item ?? "").trim()).filter(Boolean) : [];
  return { soporte: { arriba: asList(groups.arriba), abajo: asList(groups.abajo), sanJuan: asList(groups.sanJuan), riohacha: asList(groups.riohacha) }, ventas: { valledupar: asList(sales.valledupar), pueblos: asList(sales.pueblos) }, actualizadoEn: value?.actualizadoEn || null };
}
function startSupportConfigSync() {
  const firebase = window.INTERCOL_FIREBASE;
  if (!firebase?.subscribePublicSupportConfig || stopSupportConfigSync) return;
  stopSupportConfigSync = firebase.subscribePublicSupportConfig(value => {
    state.supportConfig = normalizeSupportConfig(value);
    state.supportConfigError = "";
    populateSupportConfigForm();
    renderDashboardTeams();
    renderSupportConfigUpdatedAt();
  }, error => {
    console.error("No se pudo cargar la configuración pública de equipos:", error);
    state.supportConfigError = error?.code === "permission-denied"
      ? "Firebase no permite leer esta configuración. Publica las reglas actualizadas de configuracionPublica."
      : "No se pudo cargar la configuración compartida. Revisa tu conexión.";
    renderDashboardTeams();
    const status = $("#supportConfigStatus");
    if (status) status.textContent = state.supportConfigError;
  });
}
function startAdjustmentZonesSync() {
  const firebase = window.INTERCOL_FIREBASE;
  if (!firebase?.subscribeAdjustmentZones || stopAdjustmentZonesSync) return;
  stopAdjustmentZonesSync = firebase.subscribeAdjustmentZones(zones => {
    if (Array.isArray(zones) && zones.length) state.adjustmentZones = zones.filter(zone => zone?.nombre && Number.isFinite(Number(zone.valor)) && Number(zone.valor) > 0);
    populateAdjustmentZonesForm();
  }, error => {
    console.error("No se pudo cargar el catálogo de zonas:", error);
    state.adjustmentZonesError = error?.code === "permission-denied" ? "Firebase no permite leer las zonas. Publica las reglas actualizadas de zonasReajuste." : "No se pudo cargar el catálogo de zonas.";
    const status = $("#adjustmentZonesStatus"); if (status) status.textContent = state.adjustmentZonesError;
  });
}
window.addEventListener("intercol-firebase-ready", startSupportConfigSync);
startSupportConfigSync();
window.addEventListener("intercol-firebase-ready", startAdjustmentZonesSync);
startAdjustmentZonesSync();

document.querySelectorAll(".nav-item[data-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
$("#startClientProcess").addEventListener("click", () => openClientProcessDialog());
$("#themeToggle").addEventListener("click", toggleTheme);
$("#themePill").addEventListener("click", toggleTheme);
$("#menuToggle").addEventListener("click", toggleSidebar);
$("#sidebarBackdrop").addEventListener("click", closeSidebar);
$("#personalNavToggle").addEventListener("click", () => {
  const list = $("#personalNavList");
  const expanded = $("#personalNavToggle").getAttribute("aria-expanded") === "true";
  $("#personalNavToggle").setAttribute("aria-expanded", String(!expanded));
  list.hidden = expanded;
});
document.addEventListener("keydown", event => { if (event.key === "Escape") closeSidebar(); });
window.addEventListener("resize", () => { if (window.innerWidth > 980) closeSidebar(); else syncSidebarMenu(); });
syncSidebarMenu();

applyTheme();
setInterval(() => { if (state.activeView === "dashboard") renderDashboardMessages(); }, 15000);
renderSidebar();
const savedView = loadCurrentView();
if (savedView?.view === "section" && state.sections.some((section) => section.id === savedView.sectionId)) {
  openSection(savedView.sectionId);
} else if (["dashboard", "sections", "settings"].includes(savedView?.view)) {
  setView(savedView.view);
} else {
  setView("dashboard");
}

















