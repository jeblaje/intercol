(() => {
  const fields = [...document.querySelectorAll('input[type="text"], input:not([type])')]
    .filter(field => /advisor|asesor/i.test(`${field.name} ${field.id}`));
  if (!fields.length) return;
  const options = document.createElement("datalist");
  options.id = "registeredAdvisorOptions";
  document.body.append(options);
  fields.filter(field => !field.readOnly && !field.disabled && !field.hasAttribute("list"))
    .forEach(field => field.setAttribute("list", options.id));
  let stop = null;
  let uid = "";
  const connect = () => {
    const firebase = window.parent.INTERCOL_FIREBASE;
    if (!uid || !firebase?.subscribeAdvisorOptions || stop) return;
    stop = firebase.subscribeAdvisorOptions(items => {
      const names = [...new Set(items.map(item => item.nombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
      options.replaceChildren(...names.map(name => new Option(name, name)));
    }, error => console.warn("No se pudo cargar la lista de asesores:", error));
  };
  window.addEventListener("message", event => {
    if (event.source !== window.parent || event.data?.type !== "INTERCOL_AUTH_STATE") return;
    const nextUid = event.data.user?.uid || "";
    if (uid !== nextUid) { stop?.(); stop = null; options.replaceChildren(); uid = nextUid; }
    const name = String(event.data.profile?.asesor || event.data.profile?.nombre || event.data.profile?.usuario || "");
    fields.filter(field => field.readOnly).forEach(field => { field.value = name; });
    connect();
  });
  window.parent.addEventListener("intercol-firebase-ready", connect);
})();
