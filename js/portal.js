
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: portal.js
   MÓDULO: PORTALES INSTITUCIONALES

   Controlador compartido de los portales de:
   Alumno, Docente, Vinculación y Administración.

   Cada página indica su perfil mediante el atributo
   data-portal-role del elemento <body>. Las cuentas se
   crean y administran desde el módulo de Coordinación
   (coordinador.html).
   ============================================================ */

(function () {

    "use strict";


    /* ========================================================
       1. DEPENDENCIAS Y CONFIGURACIÓN
       ======================================================== */

    const DB = window.EscuelaDB;

    const AUTH = window.EscuelaAuth;

    const $ = (selector) => document.querySelector(selector);


    const CONFIG = Object.freeze({
        noticesPageSize: 6,
        upcomingEventsLimit: 6,
        newNoticeDays: 7,
        directoryPageSize: 12,
        refreshInterval: 60000,
        sessionCheckInterval: 15000,
        toastDuration: 4500
    });


    const ROLES = [
        "Coordinador",
        "Vinculación",
        "Administración",
        "Docente",
        "Alumno"
    ];


    const PRIORITY_LABELS = {
        normal: "Normal",
        importante: "Importante",
        urgente: "Urgente"
    };


    const PRIORITY_WEIGHT = {
        normal: 1,
        importante: 2,
        urgente: 3
    };


    const AUDIENCE_LABELS = {
        Todos: "Toda la comunidad",
        Coordinador: "Coordinadores",
        Vinculación: "Vinculación",
        Administración: "Administración",
        Docente: "Docentes",
        Alumno: "Alumnos"
    };


    const LINKAGE_CATEGORIES = [
        "Becas",
        "Convocatorias",
        "Servicio social",
        "Prácticas profesionales"
    ];


    /* --------------------------------------------------------
       Configuración de cada portal.

       directory: define qué cuentas puede consultar el perfil
       (solo lectura; nunca se muestran datos criptográficos).
       -------------------------------------------------------- */

    const PORTALS = Object.freeze({

        "Alumno": {
            key: "alumno",
            area: "Comunidad estudiantil",
            codeLabel: "Matrícula",
            extraKpi: {
                label: "Avisos prioritarios",
                description: "Importantes y urgentes vigentes",
                compute: (data) => data.visibleNotices.filter(
                    (notice) => notice.prioridad !== "normal"
                ).length
            },
            directory: null
        },

        "Docente": {
            key: "docente",
            area: "Planta docente",
            codeLabel: "Número de empleado",
            extraKpi: {
                label: "Alumnos activos",
                description: "Comunidad estudiantil habilitada",
                compute: (data) => data.users.filter(
                    (user) =>
                        user.rol === "Alumno" &&
                        user.activo === true
                ).length
            },
            directory: {
                roles: ["Alumno"],
                onlyActive: true
            }
        },

        "Vinculación": {
            key: "vinculacion",
            area: "Vinculación institucional",
            codeLabel: "Número de empleado",
            extraKpi: {
                label: "Convocatorias vigentes",
                description: "Becas, servicio social y prácticas",
                compute: (data) => data.visibleNotices.filter(
                    (notice) => LINKAGE_CATEGORIES.includes(
                        notice.categoria
                    )
                ).length
            },
            directory: {
                roles: ["Alumno"],
                onlyActive: true
            }
        },

        "Administración": {
            key: "administracion",
            area: "Administración escolar",
            codeLabel: "Número de empleado",
            extraKpi: {
                label: "Usuarios activos",
                description: "Cuentas institucionales habilitadas",
                compute: (data) => data.users.filter(
                    (user) => user.activo === true
                ).length
            },
            directory: {
                roles: ROLES,
                onlyActive: false
            }
        }

    });


    const ROLE = document.body.dataset.portalRole;

    const PORTAL = PORTALS[ROLE] || null;


    const state = {
        currentUser: null,
        database: null,
        initialized: false,
        refreshing: false,
        changingPassword: false,
        loggingOut: false,
        sessionInvalid: false,
        toastTimeout: null,
        refreshTimer: null,
        sessionTimer: null,
        users: [],
        notices: [],
        events: [],
        readNotices: new Set(),
        noticesVisible: CONFIG.noticesPageSize,
        directoryVisible: CONFIG.directoryPageSize,
        detailNoticeId: null
    };


    /* ========================================================
       2. REFERENCIAS A LA INTERFAZ
       ======================================================== */

    const elements = {

        protectedApp: $("#protected-app"),
        sessionLoading: $("#session-loading"),
        sessionMessage: $("#session-loading-message"),
        sessionReturnLink: $("#session-return-link"),

        sidebar: $("#sidebar"),
        menuToggle: $("#menu-toggle"),
        sidebarUserAvatar: $("#sidebar-user-avatar"),
        sidebarUserName: $("#sidebar-user-name"),
        currentUserAvatar: $("#current-user-avatar"),
        currentUserName: $("#current-user-name"),
        accountTrigger: $("#account-trigger"),
        accountMenu: $("#account-menu"),
        accountMenuName: $("#account-menu-name"),
        accountMenuEmail: $("#account-menu-email"),
        dbDot: $("#db-dot"),
        dbStatus: $("#db-status"),

        welcomeUser: $("#welcome-user"),
        weekday: $("#dashboard-weekday"),
        day: $("#dashboard-day"),
        monthYear: $("#dashboard-month-year"),
        refreshButton: $("#refresh-dashboard-button"),
        dashboardMessage: $("#dashboard-message"),

        kpiNotices: $("#kpi-notices"),
        kpiUnread: $("#kpi-unread"),
        kpiEvents: $("#kpi-events"),
        kpiExtra: $("#kpi-extra"),
        kpiExtraLabel: $("#kpi-extra-label"),
        kpiExtraDescription: $("#kpi-extra-description"),

        noticeSearch: $("#notice-search"),
        noticeCategory: $("#notice-category-filter"),
        noticeReadFilter: $("#notice-read-filter"),
        noticesList: $("#portal-notices-list"),
        noticesResults: $("#portal-notices-results"),
        moreNoticesButton: $("#more-notices-button"),
        markAllReadButton: $("#mark-all-read-button"),

        eventsList: $("#upcoming-events-list"),

        infoName: $("#info-name"),
        infoEmail: $("#info-email"),
        infoCodeLabel: $("#info-code-label"),
        infoCode: $("#info-code"),
        infoRole: $("#info-role"),
        infoStatus: $("#info-status"),
        infoCreated: $("#info-created"),
        infoPassword: $("#info-password"),
        infoChangePassword: $("#info-change-password-button"),

        noticeDialog: $("#notice-detail-dialog"),
        detailCategory: $("#portal-detail-category"),
        detailPriority: $("#portal-detail-priority"),
        detailPinned: $("#portal-detail-pinned"),
        detailTitle: $("#portal-detail-title"),
        detailAuthorAvatar: $("#portal-detail-author-avatar"),
        detailAuthor: $("#portal-detail-author"),
        detailDate: $("#portal-detail-date"),
        detailContent: $("#portal-detail-content"),
        detailAudience: $("#portal-detail-audience"),
        detailExpiration: $("#portal-detail-expiration"),
        detailUpdated: $("#portal-detail-updated"),

        profileButton: $("#my-profile-button"),
        profileDialog: $("#profile-dialog"),
        profileAvatar: $("#profile-avatar"),
        profileName: $("#profile-name"),
        profileRole: $("#profile-role"),
        profileEmail: $("#profile-email"),
        profileCodeLabel: $("#profile-code-label"),
        profileCode: $("#profile-code"),
        profileStatus: $("#profile-status"),
        profileCreated: $("#profile-created"),
        profilePasswordDate: $("#profile-password-date"),

        changePasswordButton: $("#change-password-button"),
        changePasswordDialog: $("#change-password-dialog"),
        changePasswordForm: $("#change-password-form"),
        currentPassword: $("#current-password"),
        newPassword: $("#new-password"),
        confirmNewPassword: $("#confirm-new-password"),
        changePasswordMessage: $("#change-password-message"),
        savePasswordButton: $("#save-change-password-button"),

        logoutButton: $("#logout-button"),
        sidebarLogoutButton: $("#sidebar-logout-button"),
        logoutDialog: $("#logout-dialog"),
        confirmLogoutButton: $("#confirm-logout-button"),

        currentYear: $("#current-year"),
        toast: $("#toast")

    };


    // Elementos exclusivos de los portales con directorio.

    const directoryElements = {
        section: $("#directory-section"),
        search: $("#directory-search"),
        roleFilter: $("#directory-role-filter"),
        statusFilter: $("#directory-status-filter"),
        body: $("#directory-table-body"),
        results: $("#directory-results"),
        moreButton: $("#more-directory-button")
    };


    /* ========================================================
       3. VALIDACIÓN DE LA INTERFAZ
       ======================================================== */

    function validateInterface() {

        if (!PORTAL) {
            throw new Error(
                "La página no indica un perfil institucional válido."
            );
        }

        const missing = Object.entries(elements)
            .filter(([, element]) => !element)
            .map(([name]) => name);

        if (PORTAL.directory) {

            ["section", "search", "body", "results", "moreButton"]
                .forEach((name) => {
                    if (!directoryElements[name]) {
                        missing.push("directory." + name);
                    }
                });

        }

        if (missing.length > 0) {
            throw new Error(
                "Faltan elementos en el HTML: " +
                missing.join(", ")
            );
        }

    }


    /* ========================================================
       4. FUNCIONES AUXILIARES
       ======================================================== */

    function createElement(tag, className = "", text = null) {

        const element = document.createElement(tag);

        if (className) {
            element.className = className;
        }

        if (text !== null && text !== undefined) {
            element.textContent = String(text);
        }

        return element;

    }


    function setText(element, value) {

        if (!element) {
            return;
        }

        element.textContent =
            value === null || value === undefined || value === ""
                ? "—"
                : String(value);

    }


    function normalizeText(value) {

        return String(value ?? "")
            .normalize("NFD")
            .replace(/[̀-ͯ]/g, "")
            .trim()
            .toLowerCase();

    }


    function slug(value) {

        return normalizeText(value)
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");

    }


    function getInitials(name) {

        const parts = String(name || "")
            .trim()
            .split(/\s+/)
            .filter(Boolean);

        if (!parts.length) {
            return "ED";
        }

        return parts
            .slice(0, 2)
            .map((part) => part.charAt(0))
            .join("")
            .toUpperCase();

    }


    function formatNumber(value) {

        return new Intl.NumberFormat("es-MX")
            .format(Number(value) || 0);

    }


    function localToday() {

        const now = new Date();

        return [
            now.getFullYear(),
            String(now.getMonth() + 1).padStart(2, "0"),
            String(now.getDate()).padStart(2, "0")
        ].join("-");

    }


    function parseDate(value) {

        if (
            value === null ||
            value === undefined ||
            value === ""
        ) {
            return null;
        }

        let date;

        // Las fechas sin hora se interpretan en horario local.

        if (
            typeof value === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(value)
        ) {

            const [year, month, day] =
                value.split("-").map(Number);

            date = new Date(year, month - 1, day);

            if (
                date.getFullYear() !== year ||
                date.getMonth() !== month - 1 ||
                date.getDate() !== day
            ) {
                return null;
            }

        } else {

            date = new Date(value);

        }

        return Number.isNaN(date.getTime())
            ? null
            : date;

    }


    function getTimestamp(value) {

        const date = parseDate(value);

        return date ? date.getTime() : 0;

    }


    function formatDate(value) {

        const date = parseDate(value);

        if (!date) {
            return "Sin fecha";
        }

        return new Intl.DateTimeFormat("es-MX", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        }).format(date);

    }


    function formatDateTime(value) {

        const date = parseDate(value);

        if (!date) {
            return "Sin fecha";
        }

        return new Intl.DateTimeFormat("es-MX", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        }).format(date);

    }


    function getRoleClass(role) {

        const normalized = normalizeText(role);

        const allowed = [
            "coordinador",
            "vinculacion",
            "administracion",
            "docente",
            "alumno"
        ];

        return allowed.includes(normalized)
            ? `role-${normalized}`
            : "";

    }


    /* ========================================================
       5. NOTIFICACIONES Y MENSAJES
       ======================================================== */

    function showToast(message, type = "success") {

        if (state.toastTimeout) {
            clearTimeout(state.toastTimeout);
        }

        elements.toast.textContent = message;
        elements.toast.className = `toast show ${type}`;

        state.toastTimeout = setTimeout(() => {
            elements.toast.className = "toast";
        }, CONFIG.toastDuration);

    }


    function showDashboardMessage(message, type = "warning") {

        elements.dashboardMessage.textContent = message;
        elements.dashboardMessage.className =
            `dashboard-message ${type}`;
        elements.dashboardMessage.hidden = false;

    }


    function clearDashboardMessage() {

        elements.dashboardMessage.hidden = true;
        elements.dashboardMessage.textContent = "";
        elements.dashboardMessage.className = "dashboard-message";

    }


    function setDatabaseStatus(status, message) {

        elements.dbDot.className = `status-dot ${status}`;
        setText(elements.dbStatus, message);

    }


    /* ========================================================
       6. CONTROL DE SESIÓN
       ======================================================== */

    function stopTimers() {

        if (state.refreshTimer) {
            clearInterval(state.refreshTimer);
            state.refreshTimer = null;
        }

        if (state.sessionTimer) {
            clearInterval(state.sessionTimer);
            state.sessionTimer = null;
        }

    }


    function showSessionError(message) {

        state.sessionInvalid = true;
        state.initialized = false;
        state.currentUser = null;

        stopTimers();

        document.querySelectorAll("dialog[open]")
            .forEach((dialog) => dialog.close());

        if (elements.changePasswordForm) {
            elements.changePasswordForm.reset();
        }

        if (elements.protectedApp) {
            elements.protectedApp.hidden = true;
        }

        if (elements.sessionLoading) {
            elements.sessionLoading.hidden = false;
            elements.sessionLoading.classList.add("error");
        }

        setText(elements.sessionMessage, message);

        if (elements.sessionReturnLink) {
            elements.sessionReturnLink.hidden = false;
        }

    }


    async function verifySession() {

        if (state.sessionInvalid || state.loggingOut) {
            return false;
        }

        try {

            const user = await AUTH.getCurrentUser();

            if (state.sessionInvalid || state.loggingOut) {
                return false;
            }

            if (!user) {
                showSessionError(
                    "Tu sesión ha finalizado. " +
                    "Inicia sesión nuevamente para continuar."
                );
                return false;
            }

            // Si el perfil no coincide, enviar al portal correcto.

            if (user.rol !== ROLE) {

                showSessionError(
                    "Tu cuenta no tiene permisos para acceder " +
                    `al portal de ${ROLE}.`
                );

                try {
                    elements.sessionReturnLink.href =
                        AUTH.getRolePage(user.rol, true);
                    elements.sessionReturnLink.textContent =
                        `Ir al portal de ${user.rol}`;
                } catch (error) {
                    console.warn(error);
                }

                return false;

            }

            state.currentUser = user;

            return true;

        } catch (error) {

            console.error("Error al verificar la sesión:", error);

            showSessionError(
                "No fue posible verificar tu sesión institucional."
            );

            return false;

        }

    }


    function showProtectedApplication() {

        elements.sessionLoading.hidden = true;
        elements.protectedApp.hidden = false;

    }


    /* ========================================================
       7. INFORMACIÓN DEL USUARIO
       ======================================================== */

    function renderCurrentUser() {

        const user = state.currentUser;

        if (!user) {
            return;
        }

        const initials = getInitials(user.nombre);

        setText(elements.sidebarUserAvatar, initials);
        setText(elements.currentUserAvatar, initials);
        setText(elements.sidebarUserName, user.nombre);
        setText(elements.currentUserName, user.nombre);
        setText(elements.accountMenuName, user.nombre);
        setText(elements.accountMenuEmail, user.correo);

        setText(
            elements.welcomeUser,
            `Bienvenido, ${user.nombre}`
        );

    }


    function renderCurrentDate() {

        const now = new Date();

        setText(
            elements.weekday,
            new Intl.DateTimeFormat("es-MX", {
                weekday: "long"
            }).format(now)
        );

        setText(
            elements.day,
            String(now.getDate()).padStart(2, "0")
        );

        setText(
            elements.monthYear,
            new Intl.DateTimeFormat("es-MX", {
                month: "long",
                year: "numeric"
            }).format(now)
        );

        setText(elements.currentYear, now.getFullYear());

    }


    function renderAccountInformation(record) {

        const user = record || state.currentUser;

        if (!user) {
            return;
        }

        setText(elements.infoName, user.nombre);
        setText(elements.infoEmail, user.correo);
        setText(elements.infoCodeLabel, PORTAL.codeLabel);
        setText(elements.infoCode, user.codigo || "No asignado");
        setText(elements.infoRole, user.rol);

        setText(
            elements.infoStatus,
            user.activo === true ? "Activa" : "Inactiva"
        );

        setText(
            elements.infoCreated,
            record ? formatDate(record.creadoEn) : "—"
        );

        setText(
            elements.infoPassword,
            record ? formatDate(record.passwordUpdatedAt) : "—"
        );

    }


    /* ========================================================
       8. AVISOS LEÍDOS

       Se conservan en el almacén "configuracion" con la clave
       avisosLeidos:<id de usuario>.
       ======================================================== */

    function getReadKey() {

        return `avisosLeidos:${state.currentUser.id}`;

    }


    async function loadReadNotices() {

        try {

            const record = await DB.configuracion.get(getReadKey());

            const ids = record && Array.isArray(record.ids)
                ? record.ids.filter(Number.isSafeInteger)
                : [];

            state.readNotices = new Set(ids);

        } catch (error) {

            console.warn(
                "No se pudo consultar el registro de lectura:",
                error
            );

            state.readNotices = new Set();

        }

    }


    async function saveReadNotices() {

        // Conservar solo identificadores de avisos existentes.

        const existing = new Set(
            state.notices.map((notice) => notice.id)
        );

        const ids = [...state.readNotices]
            .filter((id) => existing.has(id));

        state.readNotices = new Set(ids);

        await DB.configuracion.save({
            clave: getReadKey(),
            ids: ids,
            actualizadoEn: new Date().toISOString()
        });

    }


    async function markNoticeAsRead(id) {

        if (state.readNotices.has(id)) {
            return;
        }

        state.readNotices.add(id);

        try {
            await saveReadNotices();
        } catch (error) {
            console.warn(
                "No se pudo guardar el aviso como leído:",
                error
            );
        }

    }


    async function markAllAsRead() {

        const visible = getVisibleNotices();

        const pending = visible.filter(
            (notice) => !state.readNotices.has(notice.id)
        );

        if (!pending.length) {
            showToast("No tienes avisos pendientes.", "success");
            return;
        }

        pending.forEach(
            (notice) => state.readNotices.add(notice.id)
        );

        try {

            await saveReadNotices();

            showToast(
                "Todos los avisos se marcaron como leídos.",
                "success"
            );

        } catch (error) {

            console.error(error);

            showToast(
                "No fue posible guardar el estado de lectura.",
                "error"
            );

        }

        renderNoticesSection();

    }


    /* ========================================================
       9. NORMALIZACIÓN Y VISIBILIDAD DE AVISOS
       ======================================================== */

    function normalizeNotice(record) {

        const recipients = Array.isArray(record.destinatarios)
            ? record.destinatarios.filter(
                (role) => role === "Todos" || ROLES.includes(role)
            )
            : [];

        return {
            ...record,
            titulo: String(record.titulo || "Aviso sin título"),
            contenido: String(
                record.contenido ??
                record.descripcion ??
                record.mensaje ??
                ""
            ),
            categoria: record.categoria || "General",
            prioridad: Object.prototype.hasOwnProperty.call(
                PRIORITY_LABELS,
                record.prioridad
            )
                ? record.prioridad
                : "normal",
            destinatarios: [...new Set(recipients)],
            destacado: record.destacado === true,
            fechaReferencia:
                record.fechaPublicacion ||
                record.fecha ||
                record.creadoEn ||
                null,
            fechaVencimiento: record.fechaVencimiento || "",
            autorNombre:
                record.autorNombre ||
                (
                    typeof record.autor === "string"
                        ? record.autor
                        : "Escuela Digital"
                ),
            autorRol: record.autorRol || ""
        };

    }


    function isExpired(notice) {

        if (!notice.fechaVencimiento) {
            return false;
        }

        const expiration = String(notice.fechaVencimiento);

        if (!parseDate(expiration)) {
            return true;
        }

        if (/^\d{4}-\d{2}-\d{2}$/.test(expiration)) {
            return expiration < localToday();
        }

        return getTimestamp(expiration) < Date.now();

    }


    function isVisibleForRole(notice) {

        return (
            notice.estado === "publicado" &&
            !isExpired(notice) &&
            (
                notice.destinatarios.includes("Todos") ||
                notice.destinatarios.includes(ROLE)
            )
        );

    }


    function getVisibleNotices() {

        return state.notices
            .filter(isVisibleForRole)
            .sort((a, b) => {

                const pinned =
                    Number(b.destacado) - Number(a.destacado);

                if (pinned) {
                    return pinned;
                }

                const priority =
                    PRIORITY_WEIGHT[b.prioridad] -
                    PRIORITY_WEIGHT[a.prioridad];

                if (priority) {
                    return priority;
                }

                return getTimestamp(b.fechaReferencia) -
                    getTimestamp(a.fechaReferencia);

            });

    }


    function isNewNotice(notice) {

        const timestamp = getTimestamp(notice.fechaReferencia);

        if (!timestamp) {
            return false;
        }

        return (
            Date.now() - timestamp <
            CONFIG.newNoticeDays * 24 * 60 * 60 * 1000
        );

    }


    /* ========================================================
       10. EVENTOS PRÓXIMOS
       ======================================================== */

    function isEventForRole(event) {

        // Los eventos sin destinatarios son institucionales.

        if (
            !Array.isArray(event.destinatarios) ||
            !event.destinatarios.length
        ) {
            return true;
        }

        return (
            event.destinatarios.includes("Todos") ||
            event.destinatarios.includes(ROLE)
        );

    }


    function getUpcomingEvents(events) {

        const now = new Date();

        const startOfToday = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate()
        ).getTime();

        return events
            .filter((event) => {

                const date = parseDate(event.fechaInicio);

                if (!date || !isEventForRole(event)) {
                    return false;
                }

                const status = normalizeText(event.estado);

                if (
                    event.activo === false ||
                    event.cancelado === true ||
                    [
                        "cancelado",
                        "cancelada",
                        "finalizado",
                        "finalizada"
                    ].includes(status)
                ) {
                    return false;
                }

                const dateOnly =
                    typeof event.fechaInicio === "string" &&
                    /^\d{4}-\d{2}-\d{2}$/.test(event.fechaInicio);

                const minimum = dateOnly
                    ? startOfToday
                    : now.getTime();

                return date.getTime() >= minimum;

            })
            .sort((a, b) => {
                return getTimestamp(a.fechaInicio) -
                    getTimestamp(b.fechaInicio);
            });

    }


    /* ========================================================
       11. CONSULTAS A INDEXEDDB
       ======================================================== */

    async function getPortalData() {

        const [users, notices, events] = await Promise.all([
            DB.usuarios.getAll(),
            DB.avisos.getAll(),
            DB.eventos.getAll()
        ]);

        if (
            !Array.isArray(users) ||
            !Array.isArray(notices) ||
            !Array.isArray(events)
        ) {
            throw new Error(
                "La base de datos devolvió registros no válidos."
            );
        }

        return { users, notices, events };

    }


    /* ========================================================
       12. ESTADOS VACÍOS
       ======================================================== */

    function createEmptyState(title, description, icon) {

        const wrapper = createElement(
            "div",
            "dashboard-empty-state"
        );

        const iconElement = createElement(
            "div",
            "dashboard-empty-icon",
            icon
        );

        iconElement.setAttribute("aria-hidden", "true");

        wrapper.append(
            iconElement,
            createElement("strong", "", title),
            createElement("p", "", description)
        );

        return wrapper;

    }


    /* ========================================================
       13. INDICADORES
       ======================================================== */

    function renderIndicators() {

        const visibleNotices = getVisibleNotices();

        const unread = visibleNotices.filter(
            (notice) => !state.readNotices.has(notice.id)
        ).length;

        const upcoming = getUpcomingEvents(state.events);

        setText(
            elements.kpiNotices,
            formatNumber(visibleNotices.length)
        );

        setText(elements.kpiUnread, formatNumber(unread));

        setText(
            elements.kpiEvents,
            formatNumber(upcoming.length)
        );

        setText(elements.kpiExtraLabel, PORTAL.extraKpi.label);

        setText(
            elements.kpiExtraDescription,
            PORTAL.extraKpi.description
        );

        setText(
            elements.kpiExtra,
            formatNumber(
                PORTAL.extraKpi.compute({
                    users: state.users,
                    visibleNotices: visibleNotices
                })
            )
        );

    }


    /* ========================================================
       14. LISTADO DE AVISOS
       ======================================================== */

    function fillCategoryFilter(visibleNotices) {

        const select = elements.noticeCategory;

        const selected = select.value;

        const categories = [
            ...new Set(
                visibleNotices.map((notice) => notice.categoria)
            )
        ].sort((a, b) => a.localeCompare(b, "es"));

        const options = [
            new Option("Todas las categorías", "")
        ];

        categories.forEach((category) => {
            options.push(new Option(category, category));
        });

        select.replaceChildren(...options);

        select.value = categories.includes(selected)
            ? selected
            : "";

    }


    function getFilteredNotices() {

        const search = normalizeText(elements.noticeSearch.value);

        const category = elements.noticeCategory.value;

        const readFilter = elements.noticeReadFilter.value;

        return getVisibleNotices().filter((notice) => {

            if (category && notice.categoria !== category) {
                return false;
            }

            const read = state.readNotices.has(notice.id);

            if (readFilter === "unread" && read) {
                return false;
            }

            if (readFilter === "read" && !read) {
                return false;
            }

            if (!search) {
                return true;
            }

            const haystack = normalizeText([
                notice.titulo,
                notice.contenido,
                notice.categoria,
                notice.autorNombre
            ].join(" "));

            return haystack.includes(search);

        });

    }


    function createNoticeItem(notice) {

        const read = state.readNotices.has(notice.id);

        const item = createElement(
            "button",
            "dashboard-notice-item portal-notice-item" +
            ` priority-${notice.prioridad}` +
            (read ? " is-read" : " is-unread")
        );

        item.type = "button";
        item.dataset.noticeId = String(notice.id);

        item.setAttribute(
            "aria-label",
            `${notice.titulo}. ${read ? "Leído" : "Sin leer"}. ` +
            "Abrir aviso completo."
        );

        const icon = createElement(
            "div",
            "dashboard-notice-icon",
            notice.prioridad === "urgente" ? "!" : "▤"
        );

        icon.setAttribute("aria-hidden", "true");

        const content = createElement(
            "div",
            "dashboard-notice-content"
        );

        const titleRow = createElement("div", "portal-notice-title-row");

        titleRow.appendChild(
            createElement(
                "strong",
                "dashboard-notice-title",
                notice.titulo
            )
        );

        if (!read) {
            titleRow.appendChild(
                createElement("span", "portal-unread-dot")
            );
        }

        const description = createElement(
            "span",
            "dashboard-notice-description",
            notice.contenido || "Sin descripción"
        );

        const meta = createElement("div", "dashboard-notice-meta");

        meta.appendChild(
            createElement(
                "span",
                "dashboard-notice-category",
                notice.categoria
            )
        );

        if (notice.prioridad !== "normal") {
            meta.appendChild(
                createElement(
                    "span",
                    `portal-priority-badge priority-${notice.prioridad}`,
                    PRIORITY_LABELS[notice.prioridad]
                )
            );
        }

        if (notice.destacado) {
            meta.appendChild(
                createElement(
                    "span",
                    "portal-pinned-badge",
                    "Destacado"
                )
            );
        }

        if (isNewNotice(notice)) {
            meta.appendChild(
                createElement("span", "portal-new-badge", "Nuevo")
            );
        }

        meta.appendChild(
            createElement(
                "span",
                "dashboard-notice-date",
                formatDate(notice.fechaReferencia)
            )
        );

        content.append(titleRow, description, meta);
        item.append(icon, content);

        return item;

    }


    function renderNoticesSection() {

        const visible = getVisibleNotices();

        fillCategoryFilter(visible);

        const filtered = getFilteredNotices();

        const shown = filtered.slice(0, state.noticesVisible);

        if (!visible.length) {

            elements.noticesList.replaceChildren(
                createEmptyState(
                    "Sin avisos vigentes",
                    "Los avisos dirigidos a tu perfil " +
                    "aparecerán en esta sección.",
                    "!"
                )
            );

        } else if (!filtered.length) {

            elements.noticesList.replaceChildren(
                createEmptyState(
                    "Sin resultados",
                    "Ningún aviso coincide con los filtros aplicados.",
                    "⌕"
                )
            );

        } else {

            const fragment = document.createDocumentFragment();

            shown.forEach((notice) => {
                fragment.appendChild(createNoticeItem(notice));
            });

            elements.noticesList.replaceChildren(fragment);

        }

        setText(
            elements.noticesResults,
            filtered.length
                ? `Mostrando ${shown.length} de ${filtered.length} avisos`
                : "0 avisos"
        );

        elements.moreNoticesButton.hidden =
            shown.length >= filtered.length;

        elements.markAllReadButton.disabled = !visible.some(
            (notice) => !state.readNotices.has(notice.id)
        );

        renderIndicators();

    }


    /* ========================================================
       15. DETALLE DE UN AVISO
       ======================================================== */

    async function openNoticeDetail(id) {

        const notice = getVisibleNotices().find(
            (item) => item.id === id
        );

        if (!notice) {
            showToast(
                "El aviso ya no está disponible.",
                "warning"
            );
            await refreshPortal({ silent: true });
            return;
        }

        state.detailNoticeId = id;

        elements.detailCategory.textContent = notice.categoria;
        elements.detailCategory.className =
            `dashboard-notice-category category-${slug(notice.categoria)}`;

        elements.detailPriority.textContent =
            PRIORITY_LABELS[notice.prioridad];
        elements.detailPriority.className =
            `portal-priority-badge priority-${notice.prioridad}`;

        elements.detailPinned.hidden = !notice.destacado;

        setText(elements.detailTitle, notice.titulo);

        setText(
            elements.detailAuthorAvatar,
            getInitials(notice.autorNombre)
        );

        setText(
            elements.detailAuthor,
            notice.autorRol
                ? `${notice.autorNombre} · ${notice.autorRol}`
                : notice.autorNombre
        );

        setText(
            elements.detailDate,
            `Publicado el ${formatDateTime(notice.fechaReferencia)}`
        );

        elements.detailContent.textContent =
            notice.contenido || "Este aviso no tiene contenido.";

        setText(
            elements.detailAudience,
            notice.destinatarios
                .map((role) => AUDIENCE_LABELS[role] || role)
                .join(", ")
        );

        setText(
            elements.detailExpiration,
            notice.fechaVencimiento
                ? formatDate(notice.fechaVencimiento)
                : "Sin fecha de vencimiento"
        );

        setText(
            elements.detailUpdated,
            formatDateTime(notice.actualizadoEn || notice.fechaReferencia)
        );

        openDialog(elements.noticeDialog);

        await markNoticeAsRead(id);

        renderNoticesSection();

    }


    /* ========================================================
       16. PRÓXIMOS EVENTOS
       ======================================================== */

    function createEventItem(event) {

        const date = parseDate(event.fechaInicio);

        const item = createElement("article", "dashboard-event-item");

        const dateBox = createElement("div", "event-date-box");

        dateBox.append(
            createElement("strong", "", date ? date.getDate() : "—"),
            createElement(
                "small",
                "",
                date
                    ? new Intl.DateTimeFormat("es-MX", {
                        month: "short"
                    }).format(date)
                    : "—"
            )
        );

        const information = createElement("div", "event-information");

        information.appendChild(
            createElement(
                "strong",
                "event-title",
                event.titulo || event.nombre || "Evento sin título"
            )
        );

        const description = event.descripcion || event.contenido;

        if (description) {
            information.appendChild(
                createElement("span", "event-description", description)
            );
        }

        const dateOnly =
            typeof event.fechaInicio === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(event.fechaInicio);

        information.appendChild(
            createElement(
                "span",
                "event-description",
                dateOnly
                    ? formatDate(event.fechaInicio)
                    : formatDateTime(event.fechaInicio)
            )
        );

        const location = event.ubicacion || event.lugar;

        if (location) {
            information.appendChild(
                createElement(
                    "span",
                    "event-location",
                    `Lugar: ${location}`
                )
            );
        }

        information.appendChild(
            createElement(
                "span",
                "event-category",
                event.categoria || "Institucional"
            )
        );

        item.append(dateBox, information);

        return item;

    }


    function renderUpcomingEvents() {

        const upcoming = getUpcomingEvents(state.events)
            .slice(0, CONFIG.upcomingEventsLimit);

        if (!upcoming.length) {

            elements.eventsList.replaceChildren(
                createEmptyState(
                    "Sin eventos próximos",
                    "Las actividades programadas por la " +
                    "institución aparecerán aquí.",
                    "□"
                )
            );

            return;

        }

        const fragment = document.createDocumentFragment();

        upcoming.forEach((event) => {
            fragment.appendChild(createEventItem(event));
        });

        elements.eventsList.replaceChildren(fragment);

    }


    /* ========================================================
       17. DIRECTORIO INSTITUCIONAL (SOLO LECTURA)
       ======================================================== */

    function getDirectoryUsers() {

        const config = PORTAL.directory;

        if (!config) {
            return [];
        }

        const search = normalizeText(directoryElements.search.value);

        const role = directoryElements.roleFilter
            ? directoryElements.roleFilter.value
            : "";

        const status = directoryElements.statusFilter
            ? directoryElements.statusFilter.value
            : "";

        return state.users
            .filter((user) => config.roles.includes(user.rol))
            .filter((user) => !config.onlyActive || user.activo === true)
            .filter((user) => !role || user.rol === role)
            .filter((user) => {
                return !status || String(user.activo === true) === status;
            })
            .filter((user) => {

                if (!search) {
                    return true;
                }

                return normalizeText([
                    user.nombre,
                    user.correo,
                    user.codigo
                ].join(" ")).includes(search);

            })
            .sort((a, b) => {
                return String(a.nombre || "").localeCompare(
                    String(b.nombre || ""),
                    "es"
                );
            });

    }


    function createDirectoryRow(user) {

        const row = document.createElement("tr");

        // Usuario.

        const identityCell = document.createElement("td");

        const identity = createElement("div", "user-cell");

        const information = createElement("div", "user-cell-info");

        information.append(
            createElement(
                "strong",
                "",
                user.nombre || "Usuario sin nombre"
            )
        );

        if (state.currentUser && user.id === state.currentUser.id) {
            information.append(
                createElement("span", "self-badge", "Tú")
            );
        }

        identity.append(
            createElement(
                "div",
                "table-avatar",
                getInitials(user.nombre)
            ),
            information
        );

        identityCell.appendChild(identity);

        // Correo.

        const emailCell = createElement(
            "td",
            "",
            user.correo || "Sin correo"
        );

        // Identificador.

        const codeCell = createElement(
            "td",
            "",
            user.codigo || "No asignado"
        );

        // Perfil.

        const roleCell = document.createElement("td");

        roleCell.appendChild(
            createElement(
                "span",
                `role-badge ${getRoleClass(user.rol)}`,
                user.rol || "Sin perfil"
            )
        );

        // Estado.

        const statusCell = document.createElement("td");

        statusCell.appendChild(
            createElement(
                "span",
                user.activo === true
                    ? "status-badge status-active"
                    : "status-badge status-inactive",
                user.activo === true ? "Activo" : "Inactivo"
            )
        );

        row.append(
            identityCell,
            emailCell,
            codeCell,
            roleCell,
            statusCell
        );

        return row;

    }


    function renderDirectory() {

        if (!PORTAL.directory) {
            return;
        }

        const users = getDirectoryUsers();

        const shown = users.slice(0, state.directoryVisible);

        if (!users.length) {

            const row = document.createElement("tr");

            const cell = createElement("td", "table-loading");

            cell.colSpan = 5;

            cell.appendChild(
                createEmptyState(
                    "Sin registros",
                    "No hay cuentas que coincidan con la búsqueda.",
                    "○"
                )
            );

            row.appendChild(cell);

            directoryElements.body.replaceChildren(row);

        } else {

            const fragment = document.createDocumentFragment();

            shown.forEach((user) => {
                fragment.appendChild(createDirectoryRow(user));
            });

            directoryElements.body.replaceChildren(fragment);

        }

        setText(
            directoryElements.results,
            `Mostrando ${shown.length} de ${users.length} registros`
        );

        directoryElements.moreButton.hidden =
            shown.length >= users.length;

    }


    /* ========================================================
       18. ACTUALIZACIÓN COMPLETA DEL PORTAL
       ======================================================== */

    function setRefreshing(value) {

        state.refreshing = value;

        elements.refreshButton.disabled = value;

        elements.refreshButton.classList.toggle("is-loading", value);

        elements.refreshButton.setAttribute(
            "aria-busy",
            String(value)
        );

    }


    async function refreshPortal(options = {}) {

        const { silent = false } = options;

        if (
            state.refreshing ||
            state.loggingOut ||
            state.changingPassword ||
            state.sessionInvalid
        ) {
            return false;
        }

        setRefreshing(true);

        try {

            if (!(await verifySession())) {
                return false;
            }

            clearDashboardMessage();

            const data = await getPortalData();

            if (!(await verifySession())) {
                return false;
            }

            state.users = data.users;
            state.notices = data.notices.map(normalizeNotice);
            state.events = data.events;

            const record = data.users.find(
                (user) => user.id === state.currentUser.id
            );

            renderCurrentUser();
            renderCurrentDate();
            renderAccountInformation(record);
            renderNoticesSection();
            renderUpcomingEvents();
            renderDirectory();

            setDatabaseStatus("ready", "Base local disponible");

            if (!silent) {
                showToast(
                    "Información actualizada correctamente.",
                    "success"
                );
            }

            return true;

        } catch (error) {

            console.error("Error al actualizar el portal:", error);

            if (!state.sessionInvalid) {

                setDatabaseStatus("error", "Error de lectura");

                showDashboardMessage(
                    "No fue posible actualizar la información. " +
                    "Los datos mostrados podrían estar desactualizados.",
                    "error"
                );

                if (!silent) {
                    showToast(
                        "Error al consultar la base de datos.",
                        "error"
                    );
                }

            }

            return false;

        } finally {

            setRefreshing(false);

        }

    }


    /* ========================================================
       19. MENÚ DE CUENTA Y MENÚ LATERAL
       ======================================================== */

    function closeAccountMenu() {

        elements.accountMenu.hidden = true;
        elements.accountTrigger.setAttribute("aria-expanded", "false");

    }


    function toggleAccountMenu() {

        const shouldOpen = elements.accountMenu.hidden;

        elements.accountMenu.hidden = !shouldOpen;
        elements.accountTrigger.setAttribute(
            "aria-expanded",
            String(shouldOpen)
        );

    }


    function closeSidebar() {

        elements.sidebar.classList.remove("open");
        elements.menuToggle.setAttribute("aria-expanded", "false");

    }


    function toggleSidebar() {

        const isOpen = elements.sidebar.classList.toggle("open");

        elements.menuToggle.setAttribute(
            "aria-expanded",
            String(isOpen)
        );

    }


    /* ========================================================
       19-B. SECCIONES DEL PORTAL (ENRUTADOR)

       Los archivos de cada perfil (alumno.js, docente.js,
       vinculacion.js, administracion.js) agregan secciones a
       window.EscuelaPortalSections. Cada sección:
         { id, label, group, icon, permission, roles,
           render: async (contenedor, ctx) => {} }
       La sección se abre con la dirección #/<id>.
       ======================================================== */

    const router = {
        sections: [],
        permisos: null,
        current: "inicio",
        token: 0,
        usersCache: null
    };


    function getRegisteredSections() {

        const registered = Array.isArray(window.EscuelaPortalSections)
            ? window.EscuelaPortalSections
            : [];

        return registered
            .filter((section) => {
                return section &&
                    typeof section.id === "string" &&
                    typeof section.render === "function" &&
                    (!section.roles || section.roles.includes(ROLE));
            })
            .sort((a, b) => (a.order ?? 50) - (b.order ?? 50));

    }


    function isAllowed(section) {

        if (!section.permission || !router.permisos) {
            return true;
        }

        return Array.isArray(router.permisos.modulos) &&
            router.permisos.modulos.includes(section.permission);

    }


    function createNavLink(href, label, iconName, id) {

        const UI = window.EscuelaUI;

        const link = document.createElement("a");

        link.href = href;
        link.className = "nav-link";
        link.dataset.view = id;

        if (UI) {
            link.appendChild(UI.icon(iconName));
        }

        const text = document.createElement("span");
        text.textContent = label;
        link.appendChild(text);

        return link;

    }


    function buildNavigation() {

        const nav = $("#portal-nav");

        if (!nav) {
            return;
        }

        const fragment = document.createDocumentFragment();

        const addTitle = (title) => {
            fragment.appendChild(createElement("div", "sidebar-section-title", title));
        };

        addTitle("GENERAL");
        fragment.appendChild(createNavLink("#/inicio", "Inicio", "star", "inicio"));

        const groups = [];

        router.sections.forEach((section) => {
            const group = section.group || "MÓDULOS";
            if (!groups.includes(group)) {
                groups.push(group);
            }
        });

        groups.forEach((group) => {

            addTitle(group);

            router.sections
                .filter((section) => (section.group || "MÓDULOS") === group)
                .forEach((section) => {

                    const link = createNavLink(
                        `#/${section.id}`,
                        section.label,
                        section.icon,
                        section.id
                    );

                    if (!isAllowed(section)) {
                        link.classList.add("is-locked");
                        link.title = "Módulo no asignado por Coordinación";
                    }

                    if (section.id === "notificaciones") {
                        link.appendChild(
                            createElement("span", "nav-count", "")
                        );
                    }

                    fragment.appendChild(link);

                });

        });

        nav.replaceChildren(fragment);

    }


    function setActiveNavigation(view) {

        document.querySelectorAll("#portal-nav .nav-link")
            .forEach((link) => {

                const active = link.dataset.view === view;

                link.classList.toggle("active", active);

                if (active) {
                    link.setAttribute("aria-current", "page");
                } else {
                    link.removeAttribute("aria-current");
                }

            });

    }


    async function updateNotificationCount() {

        const counter = document.querySelector("#portal-nav .nav-count");

        if (!counter || !window.EscuelaData || !state.currentUser) {
            return;
        }

        try {

            const pending = (await window.EscuelaData.getByIndex(
                "notificaciones",
                "usuarioId",
                state.currentUser.id
            )).filter((item) => !item.leida).length;

            counter.textContent = pending ? String(pending) : "";
            counter.hidden = !pending;

        } catch (error) {
            console.warn(error);
        }

    }


    async function audit(action, details = {}) {

        try {

            await DB.auditoria.add({
                accion: action,
                modulo: details.modulo || ROLE,
                usuarioId: state.currentUser.id,
                usuario: state.currentUser.correo,
                rol: state.currentUser.rol,
                detalles: details
            });

        } catch (error) {
            console.warn("No se pudo registrar la auditoría:", error);
        }

    }


    function getSectionContext() {

        return {
            role: ROLE,
            get user() {
                return state.currentUser;
            },
            db: DB,
            data: window.EscuelaData,
            auth: AUTH,
            ui: window.EscuelaUI,
            toast: showToast,
            audit: audit,
            permisos: router.permisos,
            go: (id) => {
                window.location.hash = `#/${id}`;
            },
            rerender: () => renderView(router.current, true),
            refreshDashboard: () => refreshPortal({ silent: true }),
            updateNotifications: updateNotificationCount,
            verifySession: verifySession,
            getUsers: async (force = false) => {
                if (!router.usersCache || force) {
                    router.usersCache = await DB.usuarios.getAll();
                }
                return router.usersCache;
            }
        };

    }


    async function renderView(view, force = false) {

        const dashboard = $("#inicio");

        const container = $("#portal-view");

        if (!container) {
            return;
        }

        if (!view || view === "inicio") {

            router.current = "inicio";
            container.hidden = true;
            container.replaceChildren();
            dashboard.hidden = false;
            setActiveNavigation("inicio");

            return;

        }

        const section = router.sections.find((item) => item.id === view);

        if (!section) {
            window.location.hash = "#/inicio";
            return;
        }

        if (router.current === view && !force && !container.hidden) {
            return;
        }

        router.current = view;
        router.usersCache = null;

        const token = ++router.token;

        dashboard.hidden = true;
        container.hidden = false;
        setActiveNavigation(view);
        window.scrollTo(0, 0);

        const UI = window.EscuelaUI;

        if (!isAllowed(section)) {

            container.replaceChildren(
                UI.header({ eyebrow: ROLE.toUpperCase(), title: section.label }),
                UI.notice(
                    "Coordinación General no te ha asignado este módulo. " +
                    "Solicita el permiso si necesitas utilizarlo.",
                    "warning"
                )
            );

            return;

        }

        container.replaceChildren(
            UI.el("div", { class: "ui-loading", text: "Cargando módulo..." })
        );

        try {

            if (!(await verifySession())) {
                return;
            }

            const content = UI.el("div", { class: "portal-view-content" });

            await section.render(content, getSectionContext());

            if (token === router.token) {
                container.replaceChildren(content);
            }

        } catch (error) {

            console.error(`Error en la sección ${section.id}:`, error);

            if (token === router.token) {
                container.replaceChildren(
                    UI.header({ eyebrow: ROLE.toUpperCase(), title: section.label }),
                    UI.notice(
                        error.message || "No fue posible cargar el módulo.",
                        "error"
                    )
                );
            }

        }

        updateNotificationCount();

    }


    function handleRoute() {

        const hash = window.location.hash || "";

        if (hash.startsWith("#/")) {
            renderView(decodeURIComponent(hash.slice(2)));
            return;
        }

        // Anclas internas del tablero (#avisos, #eventos, ...).

        renderView("inicio");

        if (hash.length > 1) {
            const target = document.getElementById(hash.slice(1));
            if (target) {
                requestAnimationFrame(() => target.scrollIntoView());
            }
        }

    }


    async function setupRouter() {

        router.sections = getRegisteredSections();

        if (window.EscuelaData) {

            try {
                await window.EscuelaData.open();
                router.permisos = await window.EscuelaData.get(
                    "permisos",
                    state.currentUser.id
                ) || null;
            } catch (error) {
                console.warn("No se pudieron consultar los permisos:", error);
            }

        }

        buildNavigation();

        window.addEventListener("hashchange", handleRoute);

        document.addEventListener("escuela:notificaciones", updateNotificationCount);

        handleRoute();

        updateNotificationCount();

    }


    /* ========================================================
       20. CONTROL DE VENTANAS MODALES
       ======================================================== */

    function openDialog(dialog) {

        if (state.sessionInvalid || state.loggingOut) {
            return;
        }

        closeAccountMenu();

        if (!dialog.open) {
            dialog.showModal();
        }

    }


    function closeDialog(dialog) {

        if (!dialog || !dialog.open) {
            return;
        }

        if (
            dialog === elements.changePasswordDialog &&
            state.changingPassword
        ) {
            return;
        }

        if (
            dialog === elements.logoutDialog &&
            state.loggingOut
        ) {
            return;
        }

        dialog.close();

    }


    /* ========================================================
       21. PERFIL PERSONAL
       ======================================================== */

    async function openProfile() {

        if (!(await verifySession())) {
            return;
        }

        try {

            const user = await DB.usuarios.getById(
                state.currentUser.id
            );

            if (!(await verifySession())) {
                return;
            }

            if (!user || user.id !== state.currentUser.id) {
                showToast(
                    "No se encontró tu información personal.",
                    "error"
                );
                return;
            }

            setText(elements.profileAvatar, getInitials(user.nombre));
            setText(elements.profileName, user.nombre);
            setText(elements.profileRole, `${user.rol} · ${PORTAL.area}`);
            setText(elements.profileEmail, user.correo);
            setText(elements.profileCodeLabel, PORTAL.codeLabel);
            setText(elements.profileCode, user.codigo || "No asignado");

            setText(
                elements.profileStatus,
                user.activo === true ? "Activa" : "Inactiva"
            );

            setText(
                elements.profileCreated,
                formatDateTime(user.creadoEn)
            );

            setText(
                elements.profilePasswordDate,
                formatDateTime(user.passwordUpdatedAt)
            );

            openDialog(elements.profileDialog);

        } catch (error) {

            console.error(error);

            showToast(
                "No fue posible consultar tu perfil.",
                "error"
            );

        }

    }


    /* ========================================================
       22. VISIBILIDAD DE CONTRASEÑAS
       ======================================================== */

    function hidePasswords() {

        document.querySelectorAll("[data-password-target]")
            .forEach((button) => {

                const target = document.getElementById(
                    button.dataset.passwordTarget
                );

                if (!target) {
                    return;
                }

                target.type = "password";
                button.textContent = "Mostrar";
                button.setAttribute("aria-pressed", "false");

            });

    }


    function togglePasswordVisibility(button) {

        const target = document.getElementById(
            button.dataset.passwordTarget
        );

        if (!target) {
            return;
        }

        const visible = target.type === "password";

        target.type = visible ? "text" : "password";
        button.textContent = visible ? "Ocultar" : "Mostrar";
        button.setAttribute("aria-pressed", String(visible));

    }


    /* ========================================================
       23. CAMBIO DE CONTRASEÑA
       ======================================================== */

    function clearPasswordMessage() {

        elements.changePasswordMessage.textContent = "";
        elements.changePasswordMessage.className = "form-message";

    }


    function showPasswordMessage(message, type = "error") {

        elements.changePasswordMessage.textContent = message;
        elements.changePasswordMessage.className =
            `form-message ${type}`;

    }


    function resetPasswordForm() {

        elements.changePasswordForm.reset();
        hidePasswords();
        clearPasswordMessage();

    }


    function setPasswordBusy(value) {

        state.changingPassword = value;

        elements.changePasswordDialog
            .querySelectorAll("input, button")
            .forEach((element) => {
                element.disabled = value;
            });

        elements.savePasswordButton.textContent = value
            ? "Guardando contraseña..."
            : "Guardar contraseña";

        elements.changePasswordForm.setAttribute(
            "aria-busy",
            String(value)
        );

    }


    async function openChangePassword() {

        if (!(await verifySession())) {
            return;
        }

        resetPasswordForm();
        openDialog(elements.changePasswordDialog);
        elements.currentPassword.focus();

    }


    async function handleChangePassword(event) {

        event.preventDefault();

        if (
            state.changingPassword ||
            state.loggingOut ||
            state.sessionInvalid
        ) {
            return;
        }

        clearPasswordMessage();

        const currentPassword = elements.currentPassword.value;
        const newPassword = elements.newPassword.value;
        const confirmation = elements.confirmNewPassword.value;

        if (!currentPassword) {
            showPasswordMessage("Introduce tu contraseña actual.");
            return;
        }

        if (newPassword !== confirmation) {
            showPasswordMessage("Las nuevas contraseñas no coinciden.");
            return;
        }

        if (currentPassword === newPassword) {
            showPasswordMessage(
                "La nueva contraseña debe ser diferente de la actual."
            );
            return;
        }

        setPasswordBusy(true);

        try {

            AUTH.validatePassword(newPassword);

            if (!(await verifySession())) {
                return;
            }

            await AUTH.changePassword(currentPassword, newPassword);

            stopTimers();
            resetPasswordForm();
            elements.protectedApp.hidden = true;
            window.location.replace("../index.html");

        } catch (error) {

            console.error("Error al cambiar la contraseña:", error);

            showPasswordMessage(
                error.message ||
                "No fue posible modificar la contraseña."
            );

            elements.currentPassword.value = "";

        } finally {

            setPasswordBusy(false);

        }

    }


    /* ========================================================
       24. CIERRE DE SESIÓN
       ======================================================== */

    function openLogoutDialog() {

        openDialog(elements.logoutDialog);

    }


    async function handleLogout() {

        if (state.loggingOut || state.changingPassword) {
            return;
        }

        state.loggingOut = true;

        stopTimers();

        elements.confirmLogoutButton.disabled = true;
        elements.confirmLogoutButton.textContent = "Cerrando sesión...";

        try {

            await AUTH.logout();

        } catch (error) {

            console.warn("Error durante el cierre de sesión:", error);

        } finally {

            resetPasswordForm();
            elements.protectedApp.hidden = true;
            window.location.replace("../index.html");

        }

    }


    /* ========================================================
       25. ACTUALIZACIÓN AUTOMÁTICA
       ======================================================== */

    function startTimers() {

        stopTimers();

        state.refreshTimer = setInterval(() => {

            if (
                state.initialized &&
                !document.hidden &&
                !state.changingPassword &&
                !state.loggingOut &&
                !elements.noticeDialog.open
            ) {
                refreshPortal({ silent: true });
            }

        }, CONFIG.refreshInterval);

        state.sessionTimer = setInterval(() => {

            if (
                state.initialized &&
                !state.loggingOut &&
                !state.changingPassword
            ) {
                verifySession();
            }

        }, CONFIG.sessionCheckInterval);

    }


    /* ========================================================
       26. EVENTOS DE LA INTERFAZ
       ======================================================== */

    function setupEvents() {

        // Actualización manual.

        elements.refreshButton.addEventListener(
            "click",
            () => refreshPortal()
        );

        // Menús.

        elements.menuToggle.addEventListener("click", toggleSidebar);

        elements.accountTrigger.addEventListener(
            "click",
            toggleAccountMenu
        );

        // Navegación interna del portal.

        $("#portal-nav").addEventListener("click", (event) => {
            if (event.target.closest(".nav-link") && window.innerWidth <= 720) {
                closeSidebar();
            }
        });

        // Avisos.

        elements.noticeSearch.addEventListener("input", () => {
            state.noticesVisible = CONFIG.noticesPageSize;
            renderNoticesSection();
        });

        [elements.noticeCategory, elements.noticeReadFilter]
            .forEach((select) => {
                select.addEventListener("change", () => {
                    state.noticesVisible = CONFIG.noticesPageSize;
                    renderNoticesSection();
                });
            });

        elements.moreNoticesButton.addEventListener("click", () => {
            state.noticesVisible += CONFIG.noticesPageSize;
            renderNoticesSection();
        });

        elements.markAllReadButton.addEventListener(
            "click",
            markAllAsRead
        );

        elements.noticesList.addEventListener("click", (event) => {

            const item = event.target.closest("[data-notice-id]");

            if (!item) {
                return;
            }

            openNoticeDetail(Number(item.dataset.noticeId));

        });

        // Directorio.

        if (PORTAL.directory) {

            [
                directoryElements.search,
                directoryElements.roleFilter,
                directoryElements.statusFilter
            ]
                .filter(Boolean)
                .forEach((control) => {
                    control.addEventListener(
                        control.tagName === "SELECT" ? "change" : "input",
                        () => {
                            state.directoryVisible =
                                CONFIG.directoryPageSize;
                            renderDirectory();
                        }
                    );
                });

            directoryElements.moreButton.addEventListener(
                "click",
                () => {
                    state.directoryVisible += CONFIG.directoryPageSize;
                    renderDirectory();
                }
            );

        }

        // Perfil y contraseña.

        elements.profileButton.addEventListener("click", openProfile);

        elements.changePasswordButton.addEventListener(
            "click",
            openChangePassword
        );

        elements.infoChangePassword.addEventListener(
            "click",
            openChangePassword
        );

        elements.changePasswordForm.addEventListener(
            "submit",
            handleChangePassword
        );

        elements.changePasswordDialog.addEventListener(
            "close",
            resetPasswordForm
        );

        elements.changePasswordDialog.addEventListener(
            "cancel",
            (event) => {
                if (state.changingPassword) {
                    event.preventDefault();
                }
            }
        );

        document.querySelectorAll("[data-password-target]")
            .forEach((button) => {
                button.addEventListener("click", () => {
                    togglePasswordVisibility(button);
                });
            });

        // Cierre de sesión.

        elements.logoutButton.addEventListener("click", openLogoutDialog);

        elements.sidebarLogoutButton.addEventListener(
            "click",
            openLogoutDialog
        );

        elements.confirmLogoutButton.addEventListener(
            "click",
            handleLogout
        );

        elements.logoutDialog.addEventListener("cancel", (event) => {
            if (state.loggingOut) {
                event.preventDefault();
            }
        });

        // Botones de cierre de ventanas.

        document.querySelectorAll("[data-close-dialog]")
            .forEach((button) => {
                button.addEventListener("click", () => {
                    closeDialog(
                        document.getElementById(button.dataset.closeDialog)
                    );
                });
            });

        // Cerrar ventanas al pulsar fuera de ellas.

        document.querySelectorAll(".module-dialog")
            .forEach((dialog) => {

                dialog.addEventListener("click", (event) => {

                    if (event.target !== dialog) {
                        return;
                    }

                    const rect = dialog.getBoundingClientRect();

                    const outside =
                        event.clientX < rect.left ||
                        event.clientX > rect.right ||
                        event.clientY < rect.top ||
                        event.clientY > rect.bottom;

                    if (outside) {
                        closeDialog(dialog);
                    }

                });

            });

        // Cerrar menús al pulsar fuera.

        document.addEventListener("click", (event) => {

            if (
                !elements.accountMenu.contains(event.target) &&
                !elements.accountTrigger.contains(event.target)
            ) {
                closeAccountMenu();
            }

            if (
                window.innerWidth <= 720 &&
                !elements.sidebar.contains(event.target) &&
                !elements.menuToggle.contains(event.target)
            ) {
                closeSidebar();
            }

        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                closeAccountMenu();
                closeSidebar();
            }
        });

        window.addEventListener("resize", () => {
            if (window.innerWidth > 720) {
                closeSidebar();
            }
        });

        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && state.initialized) {
                refreshPortal({ silent: true });
            }
        });

        window.addEventListener("pageshow", (event) => {
            if (event.persisted) {
                window.location.reload();
            }
        });

        window.addEventListener("pagehide", stopTimers);

    }


    /* ========================================================
       27. COMPROBACIÓN DE DEPENDENCIAS
       ======================================================== */

    function validateDependencies() {

        if (!DB) {
            throw new Error("No se encontró el archivo database.js.");
        }

        if (!AUTH) {
            throw new Error("No se encontró el archivo auth.js.");
        }

        if (!window.indexedDB) {
            throw new Error("El navegador no admite IndexedDB.");
        }

        if (
            typeof HTMLDialogElement === "undefined" ||
            typeof HTMLDialogElement.prototype.showModal !== "function"
        ) {
            throw new Error(
                "El navegador no admite las ventanas del sistema."
            );
        }

    }


    /* ========================================================
       28. INICIALIZACIÓN DEL PORTAL
       ======================================================== */

    async function initialize() {

        try {

            validateInterface();
            validateDependencies();

            setText(
                elements.sessionMessage,
                "Conectando con la base de datos institucional..."
            );

            state.database = await DB.open();

            setText(
                elements.sessionMessage,
                "Verificando los permisos de tu cuenta..."
            );

            if (!(await verifySession())) {
                return;
            }

            setupEvents();
            renderCurrentUser();
            renderCurrentDate();

            setText(
                elements.sessionMessage,
                "Consultando información institucional..."
            );

            await loadReadNotices();

            await refreshPortal({ silent: true });

            if (state.sessionInvalid || !(await verifySession())) {
                return;
            }

            state.initialized = true;

            showProtectedApplication();
            await setupRouter();
            startTimers();

        } catch (error) {

            console.error(
                `Error al iniciar el portal de ${ROLE}:`,
                error
            );

            showSessionError(
                error.message ||
                "No fue posible iniciar Escuela Digital."
            );

        }

    }


    /* ========================================================
       29. INICIO DE LA APLICACIÓN
       ======================================================== */

    document.addEventListener("DOMContentLoaded", initialize);


})();


/* ============================================================
   FIN DEL ARCHIVO
   ============================================================ */
