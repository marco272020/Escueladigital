
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: coordinacion-modulo.js
   MÓDULO: BASE DE LOS MÓDULOS DE COORDINACIÓN

   Funciones compartidas por calendario.html, reportes.html,
   auditoria.html y configuracion.html:
   sesión, menú lateral, menú de cuenta, perfil personal,
   cambio de contraseña y cierre de sesión.

   Cada módulo se registra con:
       window.EscuelaModulo.register({ name, init, refresh })
   ============================================================ */

(function () {

    "use strict";


    /* ========================================================
       1. DEPENDENCIAS Y ESTADO
       ======================================================== */

    const DB = window.EscuelaDB;

    const AUTH = window.EscuelaAuth;

    const $ = (selector) => document.querySelector(selector);

    const CONFIG = Object.freeze({
        sessionCheckInterval: 15000,
        toastDuration: 4500
    });

    const state = {
        module: null,
        currentUser: null,
        initialized: false,
        refreshing: false,
        changingPassword: false,
        loggingOut: false,
        sessionInvalid: false,
        toastTimeout: null,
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
        refreshButton: $("#refresh-module-button"),
        moduleMessage: $("#module-message"),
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
       3. FUNCIONES AUXILIARES (también disponibles
          para los módulos mediante EscuelaModulo.utils)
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


    function parseDate(value) {

        if (value === null || value === undefined || value === "") {
            return null;
        }

        let date;

        if (
            typeof value === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(value)
        ) {

            const [year, month, day] = value.split("-").map(Number);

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

        return Number.isNaN(date.getTime()) ? null : date;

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


    function toLocalDateKey(date) {

        return [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0")
        ].join("-");

    }


    function getRoleClass(role) {

        const normalized = normalizeText(role);

        return [
            "coordinador",
            "vinculacion",
            "administracion",
            "docente",
            "alumno"
        ].includes(normalized)
            ? `role-${normalized}`
            : "";

    }


    function createEmptyState(title, description, icon = "○") {

        const wrapper = createElement("div", "dashboard-empty-state");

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


    function csvEscape(value) {

        let text = String(value ?? "");

        // Evitar que las hojas de cálculo interpreten fórmulas.

        if (/^[=+\-@\t\r]/.test(text)) {
            text = "'" + text;
        }

        return /[",\n;]/.test(text)
            ? `"${text.replace(/"/g, '""')}"`
            : text;

    }


    function downloadFile(filename, content, type) {

        const blob = new Blob([content], { type });

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = filename;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1000);

    }


    function downloadCsv(filename, headers, rows) {

        const lines = [headers, ...rows]
            .map((row) => row.map(csvEscape).join(","));

        // BOM para que Excel reconozca los acentos.

        downloadFile(
            filename,
            "﻿" + lines.join("\r\n"),
            "text/csv;charset=utf-8"
        );

    }


    /* ========================================================
       4. NOTIFICACIONES Y MENSAJES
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


    function showMessage(message, type = "warning") {

        elements.moduleMessage.textContent = message;
        elements.moduleMessage.className = `dashboard-message ${type}`;
        elements.moduleMessage.hidden = false;

    }


    function clearMessage() {

        elements.moduleMessage.hidden = true;
        elements.moduleMessage.textContent = "";
        elements.moduleMessage.className = "dashboard-message";

    }


    function setDatabaseStatus(status, message) {

        elements.dbDot.className = `status-dot ${status}`;
        setText(elements.dbStatus, message);

    }


    /* ========================================================
       5. AUDITORÍA
       ======================================================== */

    async function audit(action, details = {}) {

        try {

            const user = state.currentUser;

            await DB.auditoria.add({
                accion: action,
                modulo: state.module ? state.module.name : "Coordinación",
                usuarioId: user ? user.id : null,
                usuario: user ? user.correo : null,
                rol: user ? user.rol : null,
                detalles: details
            });

            return true;

        } catch (error) {

            console.error("No se pudo registrar la auditoría.", error);

            return false;

        }

    }


    /* ========================================================
       6. CONTROL DE SESIÓN
       ======================================================== */

    function stopTimers() {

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
                    "a los módulos de Coordinación General."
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

    }


    /* ========================================================
       7. ACTUALIZACIÓN DEL MÓDULO
       ======================================================== */

    function setRefreshing(value) {

        state.refreshing = value;

        if (!elements.refreshButton) {
            return;
        }

        elements.refreshButton.disabled = value;
        elements.refreshButton.classList.toggle("is-loading", value);
        elements.refreshButton.setAttribute("aria-busy", String(value));

    }


    async function refresh(options = {}) {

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

            clearMessage();
            renderCurrentUser();

            await state.module.refresh(context);

            setDatabaseStatus("ready", "Base local disponible");

            if (!silent) {
                showToast(
                    "Información actualizada correctamente.",
                    "success"
                );
            }

            return true;

        } catch (error) {

            console.error(
                `Error al actualizar ${state.module.name}:`,
                error
            );

            if (!state.sessionInvalid) {

                setDatabaseStatus("error", "Error de lectura");

                showMessage(
                    "No fue posible consultar la información. " +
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
       8. MENÚS Y VENTANAS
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

        elements.menuToggle.setAttribute("aria-expanded", String(isOpen));

    }


    // Los módulos pueden bloquear el cierre de una ventana
    // mientras guardan, mediante dialog.dataset.busy = "true".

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
            dialog.dataset.busy === "true" ||
            (dialog === elements.changePasswordDialog &&
                state.changingPassword) ||
            (dialog === elements.logoutDialog && state.loggingOut)
        ) {
            return;
        }

        dialog.close();

    }


    /* ========================================================
       9. PERFIL PERSONAL
       ======================================================== */

    async function openProfile() {

        if (!(await verifySession())) {
            return;
        }

        try {

            const user = await DB.usuarios.getById(state.currentUser.id);

            if (!user) {
                showToast("No se encontró tu información personal.", "error");
                return;
            }

            setText(elements.profileAvatar, getInitials(user.nombre));
            setText(elements.profileName, user.nombre);
            setText(elements.profileRole, user.rol);
            setText(elements.profileEmail, user.correo);
            setText(elements.profileCode, user.codigo || "No asignado");
            setText(
                elements.profileStatus,
                user.activo === true ? "Activa" : "Inactiva"
            );
            setText(elements.profileCreated, formatDateTime(user.creadoEn));
            setText(
                elements.profilePasswordDate,
                formatDateTime(user.passwordUpdatedAt)
            );

            openDialog(elements.profileDialog);

        } catch (error) {

            console.error(error);
            showToast("No fue posible consultar tu perfil.", "error");

        }

    }


    /* ========================================================
       10. CONTRASEÑAS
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


    function showPasswordMessage(message, type = "error") {

        elements.changePasswordMessage.textContent = message;
        elements.changePasswordMessage.className = `form-message ${type}`;

    }


    function resetPasswordForm() {

        elements.changePasswordForm.reset();
        hidePasswords();
        showPasswordMessage("", "");
        elements.changePasswordMessage.className = "form-message";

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

        if (state.changingPassword || state.loggingOut || state.sessionInvalid) {
            return;
        }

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
                error.message || "No fue posible modificar la contraseña."
            );

            elements.currentPassword.value = "";

        } finally {

            setPasswordBusy(false);

        }

    }


    /* ========================================================
       11. CIERRE DE SESIÓN
       ======================================================== */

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
       12. EVENTOS COMUNES
       ======================================================== */

    function setupEvents() {

        if (elements.refreshButton) {
            elements.refreshButton.addEventListener(
                "click",
                () => refresh()
            );
        }

        elements.menuToggle.addEventListener("click", toggleSidebar);
        elements.accountTrigger.addEventListener("click", toggleAccountMenu);
        elements.profileButton.addEventListener("click", openProfile);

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

        document.querySelectorAll("[data-password-target]")
            .forEach((button) => {
                button.addEventListener("click", () => {
                    togglePasswordVisibility(button);
                });
            });

        const openLogout = () => openDialog(elements.logoutDialog);

        elements.logoutButton.addEventListener("click", openLogout);
        elements.sidebarLogoutButton.addEventListener("click", openLogout);
        elements.confirmLogoutButton.addEventListener("click", handleLogout);

        // Bloquear Escape mientras una ventana está ocupada.

        document.querySelectorAll(".module-dialog")
            .forEach((dialog) => {

                dialog.addEventListener("cancel", (event) => {
                    if (
                        dialog.dataset.busy === "true" ||
                        (dialog === elements.changePasswordDialog &&
                            state.changingPassword) ||
                        (dialog === elements.logoutDialog &&
                            state.loggingOut)
                    ) {
                        event.preventDefault();
                    }
                });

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

        document.querySelectorAll("[data-close-dialog]")
            .forEach((button) => {
                button.addEventListener("click", () => {
                    closeDialog(
                        document.getElementById(button.dataset.closeDialog)
                    );
                });
            });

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

        window.addEventListener("pageshow", (event) => {
            if (event.persisted) {
                window.location.reload();
            }
        });

        window.addEventListener("pagehide", stopTimers);

    }


    /* ========================================================
       13. CONTEXTO PARA LOS MÓDULOS
       ======================================================== */

    const context = {

        db: DB,

        auth: AUTH,

        get user() {
            return state.currentUser;
        },

        verifySession: verifySession,

        refresh: refresh,

        audit: audit,

        toast: showToast,

        showMessage: showMessage,

        clearMessage: clearMessage,

        openDialog: openDialog,

        closeDialog: closeDialog,

        utils: Object.freeze({
            createElement,
            setText,
            normalizeText,
            getInitials,
            formatNumber,
            parseDate,
            formatDate,
            formatDateTime,
            toLocalDateKey,
            getRoleClass,
            createEmptyState,
            downloadCsv,
            downloadFile
        })

    };


    /* ========================================================
       14. INICIALIZACIÓN
       ======================================================== */

    async function initialize() {

        try {

            const missing = Object.entries(elements)
                .filter(([name, element]) => !element && name !== "refreshButton")
                .map(([name]) => name);

            if (missing.length) {
                throw new Error(
                    "Faltan elementos en el HTML: " + missing.join(", ")
                );
            }

            if (!DB) {
                throw new Error("No se encontró el archivo database.js.");
            }

            if (!AUTH) {
                throw new Error("No se encontró el archivo auth.js.");
            }

            if (!state.module) {
                throw new Error("No se registró ningún módulo en la página.");
            }

            setText(
                elements.sessionMessage,
                "Conectando con la base de datos institucional..."
            );

            await DB.open();

            setText(
                elements.sessionMessage,
                "Verificando los permisos de tu cuenta..."
            );

            if (!(await verifySession())) {
                return;
            }

            setupEvents();
            renderCurrentUser();
            setText(elements.currentYear, new Date().getFullYear());

            if (typeof state.module.init === "function") {
                state.module.init(context);
            }

            await refresh({ silent: true });

            if (state.sessionInvalid || !(await verifySession())) {
                return;
            }

            state.initialized = true;

            elements.sessionLoading.hidden = true;
            elements.protectedApp.hidden = false;

            state.sessionTimer = setInterval(() => {
                if (
                    state.initialized &&
                    !state.loggingOut &&
                    !state.changingPassword
                ) {
                    verifySession();
                }
            }, CONFIG.sessionCheckInterval);

        } catch (error) {

            console.error("Error al iniciar el módulo:", error);

            showSessionError(
                error.message || "No fue posible iniciar Escuela Digital."
            );

        }

    }


    window.EscuelaModulo = Object.freeze({

        register: function (module) {

            if (
                !module ||
                typeof module.name !== "string" ||
                typeof module.refresh !== "function"
            ) {
                throw new Error("Módulo no válido.");
            }

            state.module = module;

        }

    });


    document.addEventListener("DOMContentLoaded", initialize);


})();


/* ============================================================
   FIN DEL ARCHIVO
   ============================================================ */
