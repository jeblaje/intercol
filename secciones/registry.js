/*
 * REGISTRO DE SECCIONES
 *
 * El dashboard NO se modifica cuando agregues una nueva sección.
 * Solo crea su carpeta dentro de /secciones y agrega un objeto aquí.
 * Todo el HTML/CSS/JS de la sección vive dentro de su propia carpeta.
 */
window.INTERCOL_SECTIONS = [
  {
    id: "recordatorios",
    name: "Recordatorios",
    description: "Agenda compromisos y recibe avisos para darles seguimiento.",
    icon: "◴",
    path: "secciones/recordatorios/index.html?v=6",
    requiresAuth: true
  },
  {
    id: "mensajes-temporales",
    name: "Mensajes temporales",
    description: "Crea y administra mensajes que aparecen en el dashboard hasta su vencimiento.",
    icon: "◷",
    path: "secciones/mensajes-temporales/index.html?v=20261224-personal-v1"
  },
  {
    id: "notificaciones-pago",
    name: "Generación de facturas",
    description: "Programa cuándo verificar que se generó la factura de cada usuario.",
    icon: "◷",
    path: "secciones/notificaciones-pago/index.html?v=20261019-reconexion-cuatro-tareas",
    requiresAuth: true
  },
  {
    id: "acceso",
    name: "Iniciar sesión / Registrarse",
    description: "Accede con tu cuenta de asesor o crea una cuenta.",
    icon: "♙",
    path: "secciones/acceso/index.html?v=20261223-firebase-wait-v1",
    hideFromLists: true
  },
  {
    id: "utilidades",
    name: "Utilidades",
    description: "Espacios para herramientas internas.",
    icon: "▦",
    path: "secciones/utilidades/index.html?v=20261224-personal-v1"
  },
  {
    id: "verificar-caja",
    name: "Verificar Caja",
    description: "Herramienta para verificar y cuadrar la caja.",
    icon: "✓",
    path: "secciones/verificar-caja/index.html?v=20261224-personal-v1",
    requiresAuth: true
  },
  {
    id: "retirados",
    name: "Retirados",
    description: "Agenda y controla los retiros de servicio.",
    icon: "↘",
    path: "secciones/retirados/index.html",
    requiresAuth: true,
    sidebarGroup: "personal"
  },
  {
    id: "retiros-tv",
    name: "Retiro de TV",
    description: "Gestiona retiros de equipos de televisión y sus tickets.",
    icon: "▣",
    path: "secciones/retiros-tv/index.html?v=20261224-personal-v1",
    requiresAuth: true,
    sidebarGroup: "personal"
  },
  {
    id: "evidencias",
    name: "Evidencias",
    description: "Registra y revisa evidencias, errores detectados y fechas de instalación.",
    icon: "▧",
    path: "secciones/evidencias/index.html?v=20261224-sin-copia-v1",
    requiresAuth: true,
    sharedWithAllAdvisors: true
  },
  {
    id: "cajas",
    name: "Cajas",
    description: "Consulta cada caja, su última verificación y el historial completo.",
    icon: "▤",
    path: "secciones/cajas/index.html?v=20261019-reconexion-cuatro-tareas",
    requiresAuth: true,
    inheritsPermissionsFrom: "verificar-caja"
  },
  {
    id: "clientes",
    name: "Clientes",
    description: "Consulta fichas de clientes e inicia el seguimiento de sus procesos.",
    icon: "♙",
    path: "secciones/clientes/index.html?v=20261020-fecha-pago-anterior"
  },
  {
    id: "reporte-servicio",
    name: "Reporte servicio",
    description: "Prepara reportes de caja ponchada y autorización de splitter.",
    icon: "▤",
    path: "secciones/reporte-servicio/index.html?v=20261229-asesor-ventas-v2"
  }
];







