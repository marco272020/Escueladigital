
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: panel-coordinador.js
   MÓDULO: PANEL GENERAL DE COORDINACIÓN
   ============================================================ */

(function () {

    "use strict";

    /* ========================================================
       1. DEPENDENCIAS Y CONFIGURACIÓN
       ======================================================== */

    const DB = window.EscuelaDB;
    const AUTH = window.EscuelaAuth;

    const $ = (selector) => document.querySelector(selector);

    const ROLE_DISTRIBUTION = [
        {
            role: "Coordinador",
            key: "coordinador"
        },
        {
            role: "Vinculación",
            key: "vinculacion"
        },
        {
            role: "Administración",
            key: "administracion"
        },
        {
            role: "Docente",
            key: "docente"
        },
        {
            role: "Alumno",
            key: "alumno"
        }
    ];

    const CONFIG = Object.freeze({
        recentUsersLimit: 5,
        recentActivityLimit: 8,
        recentNoticesLimit: 4,
        upcomingEventsLimit: 4,
        refreshInterval: 60000,
        sessionCheckInterval: 15000,
        toastDuration: 4500
    });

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
        sessionTimer: null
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

        kpiTotalUsers: $("#kpi-total-users"),
        kpiActiveUsers: $("#kpi-active-users"),
        kpiActiveDescription: $("#kpi-active-description"),
        kpiStudents: $("#kpi-students"),
        kpiTeachers: $("#kpi-teachers"),
        kpiNotices: $("#kpi-notices"),
        kpiEvents: $("#kpi-events"),

        distributionTotal: $("#distribution-total"),

        accountDonut: $("#account-donut"),
        accountActivePercent: $("#account-active-percent"),
        accountActiveCount: $("#account-active-count"),
        accountInactiveCount: $("#account-inactive-count"),

        credentialsConfigured: $("#credentials-configured-count"),
        credentialsPending: $("#credentials-pending-count"),

        activityList: $("#recent-activity-list"),
        usersList: $("#recent-users-list"),
        noticesList: $("#recent-notices-list"),
        eventsList: $("#upcoming-events-list"),

        systemStatus: $("#system-status-badge"),
        databaseName: $("#system-database-name"),
        databaseVersion: $("#system-database-version"),
        auditCount: $("#system-audit-count"),
        storageUsage: $("#system-storage-usage"),
        lastUpdate: $("#system-last-update"),

        profileButton: $("#my-profile-button"),
        profileDialog: $("#profile-dialog"),

        profileAvatar: $("#profile-avatar"),
        profileName: $("#profile-name"),
        profileRole: $("#profile-role"),
        profileEmail: $("#profile-email"),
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


    /* ========================================================
       3. VALIDACIÓN DE LA INTERFAZ
       ======================================================== */

    function validateInterface() {

        const missing = Object.entries(elements)
            .filter(([, element]) => !element)
            .map(([name]) => name);

        ROLE_DISTRIBUTION.forEach(({ key }) => {

            ["count", "percent", "track", "bar"]
                .forEach((suffix) => {

                    const id = `distribution-${key}-${suffix}`;

                    if (!document.getElementById(id)) {
                        missing.push(id);
                    }

                });

        });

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
            value === null || value === undefined
                ? "—"
                : String(value);

    }


    function normalizeText(value) {

        return String(value ?? "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim()
            .toLowerCase();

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


    function formatPercentage(value) {

        return new Intl.NumberFormat("es-MX", {
            maximumFractionDigits: 1
        }).format(value) + "%";

    }


    function calculatePercentage(value, total) {

        if (!total) {
            return 0;
        }

        return (value / total) * 100;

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


    function formatRelativeTime(value) {

        const date = parseDate(value);

        if (!date) {
            return "Sin fecha";
        }

        const difference = Date.now() - date.getTime();

        if (difference < 0) {
            return formatDateTime(date);
        }

        const minutes = Math.floor(difference / 60000);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (minutes < 1) {
            return "Ahora mismo";
        }

        if (minutes < 60) {

            return minutes === 1
                ? "Hace 1 minuto"
                : `Hace ${minutes} minutos`;

        }

        if (hours < 24) {

            return hours === 1
                ? "Hace 1 hora"
                : `Hace ${hours} horas`;

        }

        if (days < 7) {

            return days === 1
                ? "Hace 1 día"
                : `Hace ${days} días`;

        }

        return formatDate(date);

    }


    function formatBytes(bytes) {

        if (
            typeof bytes !== "number" ||
            !Number.isFinite(bytes) ||
            bytes < 0
        ) {
            return "No disponible";
        }

        if (bytes === 0) {
            return "0 B";
        }

        const units = ["B", "KB", "MB", "GB", "TB"];

        const index = Math.min(
            Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)),
            units.length - 1
        );

        const amount = bytes / Math.pow(1024, index);

        return new Intl.NumberFormat("es-MX", {
            maximumFractionDigits: 2
        }).format(amount) + " " + units[index];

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


    function hasCredentials(user) {

        return Boolean(
            user.passwordHash &&
            user.passwordSalt
        );

    }


    function sortNewest(records, dateProperty) {

        return [...records].sort((a, b) => {

            const difference =
                getTimestamp(b[dateProperty]) -
                getTimestamp(a[dateProperty]);

            return difference ||
                (Number(b.id) || 0) - (Number(a.id) || 0);

        });

    }


    /* ========================================================
       5. NOTIFICACIONES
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


    function setSystemStatus(status, message) {

        elements.systemStatus.className =
            `system-status-badge ${status}`;

        setText(elements.systemStatus, message);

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

            if (user.rol !== "Coordinador") {

                showSessionError(
                    "Tu cuenta no tiene permisos para acceder " +
                    "al panel de Coordinación General."
                );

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
       7. INFORMACIÓN DEL COORDINADOR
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


    /* ========================================================
       8. FECHA ACTUAL
       ======================================================== */

    function renderCurrentDate() {

        const now = new Date();

        const weekday = new Intl.DateTimeFormat("es-MX", {
            weekday: "long"
        }).format(now);

        const monthYear = new Intl.DateTimeFormat("es-MX", {
            month: "long",
            year: "numeric"
        }).format(now);

        setText(elements.weekday, weekday);

        setText(
            elements.day,
            String(now.getDate()).padStart(2, "0")
        );

        setText(elements.monthYear, monthYear);

        setText(elements.currentYear, now.getFullYear());

    }


    /* ========================================================
       9. CONSULTAS A INDEXEDDB
       ======================================================== */

    async function getDashboardData() {

        const [
            users,
            notices,
            events,
            audit
        ] = await Promise.all([

            DB.usuarios.getAll(),
            DB.avisos.getAll(),
            DB.eventos.getAll(),
            DB.auditoria.getAll()

        ]);

        if (
            !Array.isArray(users) ||
            !Array.isArray(notices) ||
            !Array.isArray(events) ||
            !Array.isArray(audit)
        ) {

            throw new Error(
                "La base de datos devolvió registros no válidos."
            );

        }

        return {
            users,
            notices,
            events,
            audit
        };

    }


    /* ========================================================
       10. EVENTOS PRÓXIMOS
       ======================================================== */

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

                if (!date) {
                    return false;
                }

                const status = normalizeText(event.estado);

                if (
                    event.activo === false ||
                    event.cancelado === true ||
                    status === "cancelado" ||
                    status === "cancelada" ||
                    status === "finalizado" ||
                    status === "finalizada"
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
       11. CÁLCULO DE ESTADÍSTICAS
       ======================================================== */

    function calculateStatistics(data) {

        const users = data.users;

        const total = users.length;

        const activeUsers = users.filter(
            (user) => user.activo === true
        );

        const active = activeUsers.length;
        const inactive = total - active;

        const students = activeUsers.filter(
            (user) => user.rol === "Alumno"
        ).length;

        const teachers = activeUsers.filter(
            (user) => user.rol === "Docente"
        ).length;

        const configured = users.filter(
            hasCredentials
        ).length;

        const pending = total - configured;

        const distribution = {};

        ROLE_DISTRIBUTION.forEach(({ role, key }) => {

            distribution[key] = users.filter(
                (user) => user.rol === role
            ).length;

        });

        return {

            total,
            active,
            inactive,
            students,
            teachers,
            configured,
            pending,
            distribution,

            activePercent: calculatePercentage(active, total),

            notices: data.notices.length,

            upcomingEvents: getUpcomingEvents(data.events)

        };

    }


    /* ========================================================
       12. INDICADORES PRINCIPALES
       ======================================================== */

    function renderIndicators(statistics) {

        setText(
            elements.kpiTotalUsers,
            formatNumber(statistics.total)
        );

        setText(
            elements.kpiActiveUsers,
            formatNumber(statistics.active)
        );

        setText(
            elements.kpiStudents,
            formatNumber(statistics.students)
        );

        setText(
            elements.kpiTeachers,
            formatNumber(statistics.teachers)
        );

        setText(
            elements.kpiNotices,
            formatNumber(statistics.notices)
        );

        setText(
            elements.kpiEvents,
            formatNumber(statistics.upcomingEvents.length)
        );

        setText(
            elements.kpiActiveDescription,
            `${formatPercentage(statistics.activePercent)} ` +
            "de las cuentas registradas"
        );

    }


    /* ========================================================
       13. GRÁFICO DE DISTRIBUCIÓN POR PERFILES
       ======================================================== */

    function renderRoleDistribution(statistics) {

        ROLE_DISTRIBUTION.forEach(({ key }) => {

            const count = statistics.distribution[key] || 0;

            const percentage = calculatePercentage(
                count,
                statistics.total
            );

            const countElement =
                $(`#distribution-${key}-count`);

            const percentElement =
                $(`#distribution-${key}-percent`);

            const trackElement =
                $(`#distribution-${key}-track`);

            const barElement =
                $(`#distribution-${key}-bar`);

            setText(countElement, formatNumber(count));

            setText(
                percentElement,
                formatPercentage(percentage)
            );

            barElement.style.width = `${percentage}%`;

            trackElement.setAttribute(
                "aria-valuenow",
                percentage.toFixed(1)
            );

            trackElement.setAttribute(
                "aria-valuetext",
                `${count} usuarios, ${formatPercentage(percentage)}`
            );

        });

        setText(
            elements.distributionTotal,
            formatNumber(statistics.total)
        );

    }


    /* ========================================================
       14. GRÁFICO CIRCULAR DE CUENTAS
       ======================================================== */

    function renderAccountChart(statistics) {

        elements.accountDonut.style.setProperty(
            "--active-percent",
            `${statistics.activePercent}%`
        );

        elements.accountDonut.setAttribute(
            "aria-label",
            `${statistics.active} cuentas activas y ` +
            `${statistics.inactive} cuentas inactivas`
        );

        setText(
            elements.accountActivePercent,
            formatPercentage(statistics.activePercent)
        );

        setText(
            elements.accountActiveCount,
            formatNumber(statistics.active)
        );

        setText(
            elements.accountInactiveCount,
            formatNumber(statistics.inactive)
        );

        setText(
            elements.credentialsConfigured,
            formatNumber(statistics.configured)
        );

        setText(
            elements.credentialsPending,
            formatNumber(statistics.pending)
        );

    }


    /* ========================================================
       15. ESTADOS VACÍOS
       ======================================================== */

    function renderEmptyState(container, title, description, icon) {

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

        const titleElement = createElement(
            "strong",
            "",
            title
        );

        const descriptionElement = createElement(
            "p",
            "",
            description
        );

        wrapper.append(
            iconElement,
            titleElement,
            descriptionElement
        );

        container.replaceChildren(wrapper);

    }


    /* ========================================================
       16. CONFIGURACIÓN DE ACTIVIDADES
       ======================================================== */

    const AUDIT_ACTIONS = {

        inicio_sesion: {
            title: "Inicio de sesión",
            icon: "→",
            color: "icon-green"
        },

        cierre_sesion: {
            title: "Cierre de sesión",
            icon: "←",
            color: "icon-neutral"
        },

        acceso_rechazado: {
            title: "Intento de acceso rechazado",
            icon: "!",
            color: "icon-red"
        },

        configuracion_coordinador_inicial: {
            title: "Configuración inicial de Coordinación",
            icon: "✓",
            color: "icon-blue"
        },

        usuario_creado: {
            title: "Nuevo usuario registrado",
            icon: "+",
            color: "icon-green"
        },

        usuario_actualizado: {
            title: "Información de usuario actualizada",
            icon: "✎",
            color: "icon-blue"
        },

        usuario_activado: {
            title: "Cuenta de usuario activada",
            icon: "✓",
            color: "icon-green"
        },

        usuario_desactivado: {
            title: "Cuenta de usuario desactivada",
            icon: "−",
            color: "icon-orange"
        },

        usuario_eliminado: {
            title: "Usuario eliminado",
            icon: "×",
            color: "icon-red"
        },

        contrasena_asignada: {
            title: "Credenciales de acceso asignadas",
            icon: "●",
            color: "icon-purple"
        },

        contrasena_modificada: {
            title: "Contraseña modificada",
            icon: "●",
            color: "icon-purple"
        },

        contrasena_restablecida: {
            title: "Contraseña restablecida",
            icon: "●",
            color: "icon-purple"
        },

        aviso_creado: {
            title: "Nuevo aviso institucional",
            icon: "!",
            color: "icon-orange"
        },

        aviso_actualizado: {
            title: "Aviso institucional actualizado",
            icon: "✎",
            color: "icon-orange"
        },

        aviso_eliminado: {
            title: "Aviso institucional eliminado",
            icon: "×",
            color: "icon-red"
        },

        evento_creado: {
            title: "Nuevo evento programado",
            icon: "+",
            color: "icon-teal"
        },

        evento_actualizado: {
            title: "Evento actualizado",
            icon: "✎",
            color: "icon-teal"
        },

        evento_eliminado: {
            title: "Evento eliminado",
            icon: "×",
            color: "icon-red"
        }

    };


    function getAuditAction(action) {

        if (
            Object.prototype.hasOwnProperty.call(
                AUDIT_ACTIONS,
                action
            )
        ) {

            return AUDIT_ACTIONS[action];

        }

        const readable = String(
            action || "Actividad institucional"
        ).replace(/_/g, " ");

        return {

            title: readable.charAt(0).toUpperCase() +
                readable.slice(1),

            icon: "•",

            color: "icon-neutral"

        };

    }


    /* ========================================================
       17. ACTIVIDAD RECIENTE
       ======================================================== */

    function createActivityItem(entry) {

        const action = getAuditAction(entry.accion);

        const item = createElement(
            "article",
            "activity-item"
        );

        const icon = createElement(
            "div",
            `activity-icon ${action.color}`,
            action.icon
        );

        icon.setAttribute("aria-hidden", "true");

        const content = createElement(
            "div",
            "activity-content"
        );

        const title = createElement(
            "strong",
            "activity-title",
            action.title
        );

        const moduleName = entry.modulo || "Sistema";

        let actor = "";

        if (typeof entry.actor === "string") {

            actor = entry.actor;

        } else if (
            entry.actor &&
            typeof entry.actor === "object"
        ) {

            actor = entry.actor.correo ||
                entry.actor.nombre ||
                "";

        }

        const account = typeof entry.usuario === "string"
            ? entry.usuario
            : "";

        const descriptionParts = [moduleName];

        if (actor) {
            descriptionParts.push(`Operador: ${actor}`);
        }

        if (account && account !== actor) {
            descriptionParts.push(`Cuenta: ${account}`);
        }

        const description = createElement(
            "span",
            "activity-description",
            descriptionParts.join(" · ")
        );

        const time = createElement(
            "time",
            "activity-time",
            formatRelativeTime(entry.fecha)
        );

        const date = parseDate(entry.fecha);

        if (date) {

            time.dateTime = date.toISOString();
            time.title = formatDateTime(date);

        }

        content.append(title, description);

        item.append(icon, content, time);

        return item;

    }


    function renderRecentActivity(records) {

        const recent = sortNewest(records, "fecha")
            .slice(0, CONFIG.recentActivityLimit);

        if (!recent.length) {

            renderEmptyState(
                elements.activityList,
                "Sin actividad registrada",
                "Las operaciones del sistema aparecerán aquí.",
                "≡"
            );

            return;

        }

        const fragment = document.createDocumentFragment();

        recent.forEach((entry) => {

            fragment.appendChild(
                createActivityItem(entry)
            );

        });

        elements.activityList.replaceChildren(fragment);

    }


    /* ========================================================
       18. USUARIOS RECIENTES
       ======================================================== */

    function createRecentUserItem(user) {

        const item = createElement(
            "article",
            "recent-user-item"
        );

        const avatar = createElement(
            "div",
            "recent-user-avatar",
            getInitials(user.nombre)
        );

        const information = createElement(
            "div",
            "recent-user-information"
        );

        const name = createElement(
            "strong",
            "recent-user-name",
            user.nombre || "Usuario sin nombre"
        );

        const email = createElement(
            "span",
            "recent-user-email",
            user.correo || "Sin correo registrado"
        );

        information.append(name, email);

        const meta = createElement(
            "div",
            "recent-user-meta"
        );

        const role = createElement(
            "span",
            `role-badge ${getRoleClass(user.rol)}`,
            user.rol || "Sin perfil"
        );

        const date = createElement(
            "small",
            "recent-user-date",
            formatDate(user.creadoEn)
        );

        const status = createElement(
            "span",
            user.activo === true
                ? "status-badge status-active"
                : "status-badge status-inactive",
            user.activo === true
                ? "Activo"
                : "Inactivo"
        );

        meta.append(role, status, date);

        item.append(avatar, information, meta);

        return item;

    }


    function renderRecentUsers(users) {

        const recent = sortNewest(users, "creadoEn")
            .slice(0, CONFIG.recentUsersLimit);

        if (!recent.length) {

            renderEmptyState(
                elements.usersList,
                "Sin usuarios registrados",
                "Las nuevas cuentas aparecerán en esta sección.",
                "○"
            );

            return;

        }

        const fragment = document.createDocumentFragment();

        recent.forEach((user) => {

            fragment.appendChild(
                createRecentUserItem(user)
            );

        });

        elements.usersList.replaceChildren(fragment);

    }


    /* ========================================================
       19. AVISOS RECIENTES
       ======================================================== */

    function getNoticeDate(notice) {

        return notice.fecha ||
            notice.fechaPublicacion ||
            notice.creadoEn ||
            null;

    }


    function createNoticeItem(notice) {

        const item = createElement(
            "article",
            "dashboard-notice-item"
        );

        const icon = createElement(
            "div",
            "dashboard-notice-icon",
            "!"
        );

        icon.setAttribute("aria-hidden", "true");

        const content = createElement(
            "div",
            "dashboard-notice-content"
        );

        const title = createElement(
            "strong",
            "dashboard-notice-title",
            notice.titulo || "Aviso sin título"
        );

        const description = createElement(
            "span",
            "dashboard-notice-description",
            notice.contenido ||
            notice.descripcion ||
            notice.mensaje ||
            "Sin descripción"
        );

        const meta = createElement(
            "div",
            "dashboard-notice-meta"
        );

        const category = createElement(
            "span",
            "dashboard-notice-category",
            notice.categoria || "General"
        );

        const date = createElement(
            "span",
            "dashboard-notice-date",
            formatDate(getNoticeDate(notice))
        );

        meta.append(category, date);

        content.append(title, description, meta);

        item.append(icon, content);

        return item;

    }


    function renderRecentNotices(notices) {

        const recent = [...notices]
            .sort((a, b) => {

                return getTimestamp(getNoticeDate(b)) -
                    getTimestamp(getNoticeDate(a));

            })
            .slice(0, CONFIG.recentNoticesLimit);

        if (!recent.length) {

            renderEmptyState(
                elements.noticesList,
                "Sin avisos institucionales",
                "Los avisos registrados aparecerán aquí.",
                "!"
            );

            return;

        }

        const fragment = document.createDocumentFragment();

        recent.forEach((notice) => {

            fragment.appendChild(
                createNoticeItem(notice)
            );

        });

        elements.noticesList.replaceChildren(fragment);

    }


    /* ========================================================
       20. PRÓXIMOS EVENTOS
       ======================================================== */

    function createEventItem(event) {

        const date = parseDate(event.fechaInicio);

        const item = createElement(
            "article",
            "dashboard-event-item"
        );

        const dateBox = createElement(
            "div",
            "event-date-box"
        );

        const day = createElement(
            "strong",
            "",
            date ? date.getDate() : "—"
        );

        const month = createElement(
            "small",
            "",
            date
                ? new Intl.DateTimeFormat("es-MX", {
                    month: "short"
                }).format(date)
                : "—"
        );

        dateBox.append(day, month);

        const information = createElement(
            "div",
            "event-information"
        );

        const title = createElement(
            "strong",
            "event-title",
            event.titulo || event.nombre || "Evento sin título"
        );

        information.appendChild(title);

        const description =
            event.descripcion || event.contenido;

        if (description) {

            information.appendChild(

                createElement(
                    "span",
                    "event-description",
                    description
                )

            );

        }

        const dateOnly =
            typeof event.fechaInicio === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(event.fechaInicio);

        const dateLabel = dateOnly
            ? formatDate(event.fechaInicio)
            : formatDateTime(event.fechaInicio);

        information.appendChild(

            createElement(
                "span",
                "event-description",
                dateLabel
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


    function renderUpcomingEvents(events) {

        const upcoming = events.slice(
            0,
            CONFIG.upcomingEventsLimit
        );

        if (!upcoming.length) {

            renderEmptyState(
                elements.eventsList,
                "Sin eventos próximos",
                "Las actividades programadas aparecerán aquí.",
                "□"
            );

            return;

        }

        const fragment = document.createDocumentFragment();

        upcoming.forEach((event) => {

            fragment.appendChild(
                createEventItem(event)
            );

        });

        elements.eventsList.replaceChildren(fragment);

    }


    /* ========================================================
       21. INFORMACIÓN TÉCNICA DEL SISTEMA
       ======================================================== */

    async function getStorageUsage() {

        try {

            if (
                !navigator.storage ||
                typeof navigator.storage.estimate !== "function"
            ) {

                return "No disponible";

            }

            const estimate = await navigator.storage.estimate();

            if (typeof estimate.usage !== "number") {

                return "No disponible";

            }

            return formatBytes(estimate.usage);

        } catch (error) {

            console.warn(
                "No se pudo estimar el almacenamiento:",
                error
            );

            return "No disponible";

        }

    }


    async function renderSystemInformation(data) {

        const connection = state.database;

        setText(
            elements.databaseName,
            connection && connection.name
                ? connection.name
                : "EscuelaDigitalDB"
        );

        setText(
            elements.databaseVersion,
            connection && Number.isInteger(connection.version)
                ? connection.version
                : "No disponible"
        );

        setText(
            elements.auditCount,
            formatNumber(data.audit.length)
        );

        const usage = await getStorageUsage();

        if (state.sessionInvalid || state.loggingOut) {
            return;
        }

        setText(elements.storageUsage, usage);

        setText(
            elements.lastUpdate,
            formatDateTime(new Date())
        );

        setSystemStatus("ready", "Sistema operativo");

        setDatabaseStatus(
            "ready",
            "Base local disponible"
        );

    }


    /* ========================================================
       22. ACTUALIZACIÓN COMPLETA DEL PANEL
       ======================================================== */

    function setRefreshing(value) {

        state.refreshing = value;

        elements.refreshButton.disabled = value;

        elements.refreshButton.classList.toggle(
            "is-loading",
            value
        );

        elements.refreshButton.setAttribute(
            "aria-busy",
            String(value)
        );

    }


    async function refreshDashboard(options = {}) {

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

            const data = await getDashboardData();

            if (!(await verifySession())) {
                return false;
            }

            const statistics = calculateStatistics(data);

            renderCurrentUser();
            renderCurrentDate();

            renderIndicators(statistics);
            renderRoleDistribution(statistics);
            renderAccountChart(statistics);

            renderRecentActivity(data.audit);
            renderRecentUsers(data.users);
            renderRecentNotices(data.notices);

            renderUpcomingEvents(
                statistics.upcomingEvents
            );

            await renderSystemInformation(data);

            if (!(await verifySession())) {
                return false;
            }

            const knownRoles = Object.values(
                statistics.distribution
            ).reduce((sum, value) => sum + value, 0);

            if (knownRoles !== statistics.total) {

                showDashboardMessage(
                    "Existen usuarios con perfiles no reconocidos. " +
                    "Revisa sus registros en Administración de usuarios.",
                    "warning"
                );

            }

            if (!silent) {

                showToast(
                    "Información actualizada correctamente.",
                    "success"
                );

            }

            return true;

        } catch (error) {

            console.error(
                "Error al actualizar el panel:",
                error
            );

            if (!state.sessionInvalid) {

                setSystemStatus(
                    "error",
                    "Error de consulta"
                );

                setDatabaseStatus(
                    "error",
                    "Error de lectura"
                );

                showDashboardMessage(
                    "No fue posible actualizar la información. " +
                    "Los datos mostrados podrían estar desactualizados. " +
                    "Intenta actualizar nuevamente.",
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
       23. MENÚ DE CUENTA
       ======================================================== */

    function closeAccountMenu() {

        elements.accountMenu.hidden = true;

        elements.accountTrigger.setAttribute(
            "aria-expanded",
            "false"
        );

    }


    function toggleAccountMenu() {

        const shouldOpen = elements.accountMenu.hidden;

        elements.accountMenu.hidden = !shouldOpen;

        elements.accountTrigger.setAttribute(
            "aria-expanded",
            String(shouldOpen)
        );

    }


    /* ========================================================
       24. MENÚ LATERAL
       ======================================================== */

    function closeSidebar() {

        elements.sidebar.classList.remove("open");

        elements.menuToggle.setAttribute(
            "aria-expanded",
            "false"
        );

    }


    function toggleSidebar() {

        const isOpen = elements.sidebar.classList.toggle(
            "open"
        );

        elements.menuToggle.setAttribute(
            "aria-expanded",
            String(isOpen)
        );

    }


    /* ========================================================
       25. CONTROL DE VENTANAS MODALES
       ======================================================== */

    function openDialog(dialog) {

        if (
            state.sessionInvalid ||
            state.loggingOut
        ) {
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
       26. PERFIL PERSONAL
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

            setText(
                elements.profileAvatar,
                getInitials(user.nombre)
            );

            setText(elements.profileName, user.nombre);
            setText(elements.profileRole, user.rol);
            setText(elements.profileEmail, user.correo);

            setText(
                elements.profileCode,
                user.codigo || "No asignado"
            );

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
       27. VISIBILIDAD DE CONTRASEÑAS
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

                button.setAttribute(
                    "aria-pressed",
                    "false"
                );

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

        button.textContent = visible
            ? "Ocultar"
            : "Mostrar";

        button.setAttribute(
            "aria-pressed",
            String(visible)
        );

    }


    /* ========================================================
       28. CAMBIO DE CONTRASEÑA
       ======================================================== */

    function clearPasswordMessage() {

        elements.changePasswordMessage.textContent = "";

        elements.changePasswordMessage.className =
            "form-message";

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

        const currentPassword =
            elements.currentPassword.value;

        const newPassword =
            elements.newPassword.value;

        const confirmation =
            elements.confirmNewPassword.value;

        if (!currentPassword) {

            showPasswordMessage(
                "Introduce tu contraseña actual."
            );

            return;

        }

        if (newPassword !== confirmation) {

            showPasswordMessage(
                "Las nuevas contraseñas no coinciden."
            );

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

            await AUTH.changePassword(
                currentPassword,
                newPassword
            );

            stopTimers();

            resetPasswordForm();

            elements.protectedApp.hidden = true;

            window.location.replace("../index.html");

        } catch (error) {

            console.error(
                "Error al cambiar la contraseña:",
                error
            );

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
       29. CIERRE DE SESIÓN
       ======================================================== */

    function openLogoutDialog() {

        openDialog(elements.logoutDialog);

    }


    async function handleLogout() {

        if (
            state.loggingOut ||
            state.changingPassword
        ) {
            return;
        }

        state.loggingOut = true;

        stopTimers();

        elements.confirmLogoutButton.disabled = true;

        elements.confirmLogoutButton.textContent =
            "Cerrando sesión...";

        try {

            await AUTH.logout();

        } catch (error) {

            console.warn(
                "Error durante el cierre de sesión:",
                error
            );

        } finally {

            resetPasswordForm();

            elements.protectedApp.hidden = true;

            window.location.replace("../index.html");

        }

    }


    /* ========================================================
       30. MÓDULOS TODAVÍA NO DISPONIBLES
       ======================================================== */

    function handleUnavailableModule(event) {

        event.preventDefault();

        const moduleName =
            event.currentTarget.dataset.module ||
            "Este módulo";

        showToast(
            `${moduleName} todavía no está habilitado.`,
            "warning"
        );

    }


    /* ========================================================
       31. ACTUALIZACIÓN AUTOMÁTICA
       ======================================================== */

    function startTimers() {

        stopTimers();

        state.refreshTimer = setInterval(() => {

            if (
                state.initialized &&
                !document.hidden &&
                !state.changingPassword &&
                !state.loggingOut
            ) {

                refreshDashboard({
                    silent: true
                });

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
       32. EVENTOS DE LA INTERFAZ
       ======================================================== */

    function setupEvents() {

        // Actualización manual.

        elements.refreshButton.addEventListener(
            "click",
            () => refreshDashboard()
        );


        // Menú lateral.

        elements.menuToggle.addEventListener(
            "click",
            toggleSidebar
        );


        // Menú de cuenta.

        elements.accountTrigger.addEventListener(
            "click",
            toggleAccountMenu
        );


        // Perfil personal.

        elements.profileButton.addEventListener(
            "click",
            openProfile
        );


        // Cambio de contraseña.

        elements.changePasswordButton.addEventListener(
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


        // Mostrar y ocultar contraseñas.

        document.querySelectorAll("[data-password-target]")
            .forEach((button) => {

                button.addEventListener("click", () => {

                    togglePasswordVisibility(button);

                });

            });


        // Cierre de sesión.

        elements.logoutButton.addEventListener(
            "click",
            openLogoutDialog
        );

        elements.sidebarLogoutButton.addEventListener(
            "click",
            openLogoutDialog
        );

        elements.confirmLogoutButton.addEventListener(
            "click",
            handleLogout
        );

        elements.logoutDialog.addEventListener(
            "cancel",
            (event) => {

                if (state.loggingOut) {
                    event.preventDefault();
                }

            }
        );


        // Botones de cierre de ventanas.

        document.querySelectorAll("[data-close-dialog]")
            .forEach((button) => {

                button.addEventListener("click", () => {

                    const dialog = document.getElementById(
                        button.dataset.closeDialog
                    );

                    closeDialog(dialog);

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


        // Módulos pendientes.

        document.querySelectorAll(
            ".disabled-link, .disabled-module"
        ).forEach((element) => {

            element.addEventListener(
                "click",
                handleUnavailableModule
            );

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


        // Control mediante teclado.

        document.addEventListener("keydown", (event) => {

            if (event.key === "Escape") {

                closeAccountMenu();
                closeSidebar();

            }

        });


        // Adaptación del menú al tamaño de pantalla.

        window.addEventListener("resize", () => {

            if (window.innerWidth > 720) {

                closeSidebar();

            }

        });


        // Actualizar al regresar a la pestaña.

        document.addEventListener(
            "visibilitychange",
            () => {

                if (
                    !document.hidden &&
                    state.initialized
                ) {

                    refreshDashboard({
                        silent: true
                    });

                }

            }
        );


        // Comprobar la sesión al recuperar una página
        // desde la memoria de navegación del navegador.

        window.addEventListener("pageshow", (event) => {

            if (event.persisted) {

                window.location.reload();

            }

        });


        // Detener temporizadores al abandonar la página.

        window.addEventListener("pagehide", () => {

            stopTimers();

        });

    }


    /* ========================================================
       33. COMPROBACIÓN DE DEPENDENCIAS
       ======================================================== */

    function validateDependencies() {

        if (!DB) {

            throw new Error(
                "No se encontró el archivo database.js."
            );

        }

        if (!AUTH) {

            throw new Error(
                "No se encontró el archivo auth.js."
            );

        }

        if (!window.indexedDB) {

            throw new Error(
                "El navegador no admite IndexedDB."
            );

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
       34. INICIALIZACIÓN DEL PANEL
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

            const validSession = await verifySession();

            if (!validSession) {
                return;
            }

            setupEvents();

            renderCurrentUser();

            renderCurrentDate();

            setText(
                elements.sessionMessage,
                "Consultando información institucional..."
            );

            await refreshDashboard({
                silent: true
            });

            if (state.sessionInvalid) {
                return;
            }

            if (!(await verifySession())) {
                return;
            }

            state.initialized = true;

            showProtectedApplication();

            startTimers();

        } catch (error) {

            console.error(
                "Error al iniciar el panel de Coordinación:",
                error
            );

            showSessionError(
                error.message ||
                "No fue posible iniciar Escuela Digital."
            );

        }

    }


    /* ========================================================
       35. INICIO DE LA APLICACIÓN
       ======================================================== */

    document.addEventListener(
        "DOMContentLoaded",
        initialize
    );

})();

/* ============================================================
   FIN DEL ARCHIVO
   ============================================================ */
