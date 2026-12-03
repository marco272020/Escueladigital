
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: coordinador.js
   MÓDULO: COORDINACIÓN GENERAL
   ============================================================ */

(function () {

    "use strict";

    /* ========================================================
       1. CONFIGURACIÓN GENERAL
       ======================================================== */

    const DB = window.EscuelaDB;
    const AUTH = window.EscuelaAuth;

    const ROLES = Object.freeze([
        "Coordinador",
        "Vinculación",
        "Administración",
        "Docente",
        "Alumno"
    ]);

    const ROLE_CLASSES = Object.freeze({
        "Coordinador": "role-coordinador",
        "Vinculación": "role-vinculacion",
        "Administración": "role-administracion",
        "Docente": "role-docente",
        "Alumno": "role-alumno"
    });

    const ROLE_COUNTERS = Object.freeze({
        "Coordinador": "count-coordinador",
        "Vinculación": "count-vinculacion",
        "Administración": "count-administracion",
        "Docente": "count-docente",
        "Alumno": "count-alumno"
    });

    let currentUser = null;
    let users = [];
    let ready = false;
    let busy = false;
    let editingUserId = null;
    let toastTimeout = null;
    let sessionTimer = null;
    let sessionCheckRunning = false;
    let leaving = false;

    const $ = id => document.getElementById(id);


    /* ========================================================
       2. FUNCIONES GENERALES
       ======================================================== */

    function normalizeText(value) {

        return String(value ?? "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim()
            .toLowerCase();

    }

    function getInitials(name) {

        return String(name || "Usuario")
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(word => word.charAt(0).toUpperCase())
            .join("");

    }

    function formatDate(value) {

        if (!value) return "Sin registro";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "Sin registro";
        }

        return new Intl.DateTimeFormat("es-MX", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        }).format(date);

    }

    function setText(id, value) {

        const element = $(id);

        if (element) {
            element.textContent = String(value ?? "");
        }

    }

    function createElement(tag, className = "", text = "") {

        const element = document.createElement(tag);

        if (className) {
            element.className = className;
        }

        if (text !== "") {
            element.textContent = String(text);
        }

        return element;

    }

    function hasCredentials(user) {

        return Boolean(
            user &&
            user.passwordHash &&
            user.passwordSalt &&
            user.passwordIterations
        );

    }

    function isCurrentUser(user) {

        return Boolean(
            currentUser &&
            user &&
            Number(user.id) === Number(currentUser.id)
        );

    }


    /* ========================================================
       3. NOTIFICACIONES
       ======================================================== */

    function showToast(message, type = "") {

        const toast = $("toast");

        toast.textContent = message;

        toast.className =
            "toast show" + (type ? " " + type : "");

        clearTimeout(toastTimeout);

        toastTimeout = setTimeout(() => {

            toast.classList.remove("show");

        }, 4500);

    }

    function showMessage(id, message, type = "error") {

        const element = $(id);

        element.textContent = message;
        element.className = "form-message " + type;

    }

    function clearMessage(id) {

        const element = $(id);

        element.textContent = "";
        element.className = "form-message";

    }

    function updateDatabaseStatus(status, message) {

        $("db-dot").className =
            "status-dot" + (status ? " " + status : "");

        setText("db-status", message);

    }


    /* ========================================================
       4. CONTROL DE OPERACIONES SIMULTÁNEAS
       ======================================================== */

    function setBusy(value) {

        busy = value;

        const disabled = busy || !ready || leaving;

        const controls = document.querySelectorAll(
            "#protected-app button, " +
            "#protected-app input, " +
            "#protected-app select, " +
            ".module-dialog button, " +
            ".module-dialog input"
        );

        controls.forEach(element => {

            if (disabled) {

                if (!element.hasAttribute("data-previous-disabled")) {

                    element.dataset.previousDisabled =
                        String(element.disabled);

                }

                element.disabled = true;

            } else {

                if (element.hasAttribute("data-previous-disabled")) {

                    element.disabled =
                        element.dataset.previousDisabled === "true";

                    delete element.dataset.previousDisabled;

                }

            }

        });

        if (!disabled) {
            syncUserFormControls();
            syncTableControls();
        }

    }

    function syncUserFormControls() {

        const editing = editingUserId !== null;

        const ownAccount =
            editing &&
            currentUser &&
            Number(editingUserId) === Number(currentUser.id);

        $("user-password").disabled = editing;
        $("user-confirm-password").disabled = editing;

        $("user-password").required = !editing;
        $("user-confirm-password").required = !editing;

        $("user-role").disabled = Boolean(ownAccount);
        $("user-status").disabled = Boolean(ownAccount);

        // El correo propio permanece fijo para evitar
        // inconsistencias con la sesión existente.

        $("user-email").disabled = Boolean(ownAccount);

    }

    function syncTableControls() {

        document.querySelectorAll(
            ".action-button[data-permanent-disabled]"
        ).forEach(button => {

            button.disabled = true;

        });

    }


    /* ========================================================
       5. SEGURIDAD LOCAL Y VERIFICACIÓN DE SESIÓN
       ======================================================== */

    function showSessionError(message) {

        ready = false;

        $("protected-app").hidden = true;
        $("session-loading").hidden = false;

        $("session-loading").classList.add("error");

        setText("session-loading-message", message);

        $("session-return-link").hidden = false;

    }

    function returnToLogin() {

        leaving = true;
        ready = false;

        clearInterval(sessionTimer);

        document.querySelectorAll("dialog[open]")
            .forEach(dialog => dialog.close());

        document.querySelectorAll('input[type="password"]')
            .forEach(input => input.value = "");

        $("users-table-body").replaceChildren();

        users = [];
        currentUser = null;

        $("protected-app").hidden = true;
        $("session-loading").hidden = false;

        setText(
            "session-loading-message",
            "Regresando al inicio de sesión..."
        );

        window.location.replace("../index.html");

    }

    async function requireCoordinator() {

        if (leaving) {
            throw new Error("La sesión está finalizando.");
        }

        const user = await AUTH.getCurrentUser();

        if (
            !user ||
            user.rol !== "Coordinador" ||
            user.activo !== true
        ) {

            try {
                await AUTH.logout();
            } catch (error) {
                console.error(error);
            }

            returnToLogin();

            throw new Error(
                "Tu sesión no es válida o no tienes permisos."
            );

        }

        currentUser = user;

        return user;

    }

    async function checkSession() {

        if (
            !ready ||
            leaving ||
            busy ||
            sessionCheckRunning
        ) return;

        sessionCheckRunning = true;

        try {

            await requireCoordinator();
            renderCurrentUser();

        } catch (error) {

            if (!leaving) {

                showSessionError(
                    "No se pudo comprobar la sesión. " +
                    "Regresa al inicio de sesión."
                );

            }

        } finally {

            sessionCheckRunning = false;

        }

    }

    function startSessionMonitoring() {

        clearInterval(sessionTimer);

        // Comprobación periódica cada 30 segundos.

        sessionTimer = setInterval(checkSession, 30000);

    }


    /* ========================================================
       6. IDENTIFICACIÓN DEL COORDINADOR
       ======================================================== */

    function renderCurrentUser() {

        if (!currentUser) return;

        const initials = getInitials(currentUser.nombre);

        setText("sidebar-user-avatar", initials);
        setText("sidebar-user-name", currentUser.nombre);

        setText("current-user-avatar", initials);
        setText("current-user-name", currentUser.nombre);
        setText("current-user-role", currentUser.rol);

        setText("account-menu-name", currentUser.nombre);
        setText("account-menu-email", currentUser.correo);

    }


    /* ========================================================
       7. AUDITORÍA DE OPERACIONES
       ======================================================== */

    async function registerAudit(action, target, details = {}) {

        try {

            await DB.auditoria.add({

                accion: action,
                modulo: "Usuarios",

                actorId: currentUser?.id ?? null,
                actor: currentUser?.correo ?? "",
                actorNombre: currentUser?.nombre ?? "",
                actorRol: currentUser?.rol ?? "",

                usuarioId: target?.id ?? null,
                usuario: target?.correo ?? "",

                detalles: details

            });

            return true;

        } catch (error) {

            console.error(
                "No se pudo registrar la auditoría:",
                error
            );

            return false;

        }

    }

    // Solo se incluyen datos administrativos.
    // Nunca se guardan contraseñas, hashes o salts en auditoría.

    function administrativeData(user) {

        return {

            nombre: user.nombre,
            correo: user.correo,
            codigo: user.codigo || "",
            rol: user.rol,
            activo: user.activo === true

        };

    }


    /* ========================================================
       8. CARGAR USUARIOS
       ======================================================== */

    async function loadUsers() {

        const records = await DB.usuarios.getAll();

        users = records.sort((a, b) => {

            return String(a.nombre || "").localeCompare(
                String(b.nombre || ""),
                "es",
                { sensitivity: "base" }
            );

        });

        updateStatistics();
        renderUsers();

    }

    async function refreshUsers() {

        if (!ready || busy) return;

        setBusy(true);

        try {

            await requireCoordinator();
            await loadUsers();

            showToast(
                "Directorio actualizado correctamente.",
                "success"
            );

        } catch (error) {

            if (!leaving) {
                showToast(error.message, "error");
            }

        } finally {

            setBusy(false);

        }

    }


    /* ========================================================
       9. ESTADÍSTICAS DINÁMICAS
       ======================================================== */

    function updateStatistics() {

        const total = users.length;

        const active = users.filter(
            user => user.activo === true
        ).length;

        setText("total-users", total);
        setText("active-users", active);
        setText("inactive-users", total - active);

        ROLES.forEach(role => {

            const count = users.filter(
                user => user.rol === role
            ).length;

            setText(ROLE_COUNTERS[role], count);

        });

    }


    /* ========================================================
       10. FILTRAR USUARIOS
       ======================================================== */

    function getFilteredUsers() {

        const search = normalizeText(
            $("user-search").value
        );

        const role = $("role-filter").value;
        const status = $("status-filter").value;

        const credentials =
            $("credentials-filter").value;

        return users.filter(user => {

            const searchable = normalizeText([

                user.nombre,
                user.correo,
                user.codigo,
                user.rol

            ].join(" "));

            const matchesSearch =
                !search || searchable.includes(search);

            const matchesRole =
                !role || user.rol === role;

            const matchesStatus =
                !status ||
                String(user.activo === true) === status;

            let matchesCredentials = true;

            if (credentials === "configured") {

                matchesCredentials = hasCredentials(user);

            } else if (credentials === "pending") {

                matchesCredentials = !hasCredentials(user);

            }

            return (

                matchesSearch &&
                matchesRole &&
                matchesStatus &&
                matchesCredentials

            );

        });

    }


    /* ========================================================
       11. CREAR BOTONES DE LA TABLA
       ======================================================== */

    function createActionButton(
        text,
        className,
        action,
        userId,
        permanentDisabled = false
    ) {

        const button = createElement(

            "button",
            "action-button " + className,
            text

        );

        button.type = "button";
        button.dataset.action = action;
        button.dataset.id = String(userId);

        button.disabled =
            permanentDisabled || busy || !ready;

        if (permanentDisabled) {

            button.dataset.permanentDisabled = "true";

            button.title =
                "Esta operación no está permitida.";

        } else if (busy || !ready) {

            button.dataset.previousDisabled = "false";

        }

        return button;

    }


    /* ========================================================
       12. CREAR FILA DE USUARIO
       ======================================================== */

    function createUserRow(user) {

        const row = document.createElement("tr");

        const ownAccount = isCurrentUser(user);

        if (ownAccount) {
            row.classList.add("current-user-row");
        }

        // Identidad del usuario.

        const identityCell = document.createElement("td");

        const identity = createElement("div", "user-cell");

        const avatar = createElement(
            "div",
            "table-avatar",
            getInitials(user.nombre)
        );

        const information = createElement(
            "div",
            "user-cell-info"
        );

        information.append(

            createElement(
                "strong",
                "",
                user.nombre || "Sin nombre"
            ),

            createElement(
                "small",
                "",
                "Registro: " + formatDate(user.creadoEn)
            )

        );

        if (ownAccount) {

            information.append(
                createElement(
                    "span",
                    "self-badge",
                    "Tu cuenta"
                )
            );

        }

        identity.append(avatar, information);
        identityCell.append(identity);

        // Correo e identificador.

        const emailCell = createElement(
            "td",
            "",
            user.correo || "—"
        );

        const codeCell = createElement(
            "td",
            "",
            user.codigo || "—"
        );

        // Perfil institucional.

        const roleCell = document.createElement("td");

        roleCell.append(

            createElement(

                "span",

                "role-badge " +
                (ROLE_CLASSES[user.rol] || ""),

                user.rol || "Sin perfil"

            )

        );

        // Estado de la cuenta.

        const active = user.activo === true;

        const statusCell = document.createElement("td");

        statusCell.append(

            createElement(

                "span",

                "status-badge " +
                (active ? "status-active" : "status-inactive"),

                active ? "Activo" : "Inactivo"

            )

        );

        // Estado de las credenciales.

        const configured = hasCredentials(user);

        const credentialsCell =
            document.createElement("td");

        credentialsCell.append(

            createElement(

                "span",

                "credentials-badge " +

                (configured
                    ? "credentials-configured"
                    : "credentials-pending"),

                configured
                    ? "Configuradas"
                    : "Pendientes"

            )

        );

        // Acciones administrativas.

        const actionsCell = document.createElement("td");

        const actions = createElement(
            "div",
            "table-actions"
        );

        actions.append(

            createActionButton(
                "Editar",
                "action-edit",
                "edit",
                user.id
            ),

            createActionButton(
                "Credenciales",
                "action-credentials",
                "credentials",
                user.id
            ),

            createActionButton(
                active ? "Desactivar" : "Activar",
                active ? "action-disable" : "action-enable",
                "toggle",
                user.id,
                ownAccount
            ),

            createActionButton(
                "Eliminar",
                "action-delete",
                "delete",
                user.id,
                ownAccount
            )

        );

        actionsCell.append(actions);

        row.append(

            identityCell,
            emailCell,
            codeCell,
            roleCell,
            statusCell,
            credentialsCell,
            actionsCell

        );

        return row;

    }


    /* ========================================================
       13. ESTADOS VACÍOS
       ======================================================== */

    function renderEmptyState() {

        const row = document.createElement("tr");

        const cell = createElement("td", "table-empty");

        cell.colSpan = 7;

        const container = createElement(
            "div",
            "empty-state"
        );

        container.append(

            createElement(
                "div",
                "empty-state-icon",
                "♙"
            ),

            createElement(
                "strong",
                "",
                users.length
                    ? "No se encontraron resultados"
                    : "No hay usuarios registrados"
            ),

            createElement(
                "p",
                "",
                users.length
                    ? "Modifica los filtros de búsqueda."
                    : "Registra un usuario para comenzar."
            )

        );

        cell.append(container);
        row.append(cell);

        $("users-table-body").append(row);

    }


    /* ========================================================
       14. RENDERIZAR DIRECTORIO
       ======================================================== */

    function renderUsers() {

        const filtered = getFilteredUsers();

        const body = $("users-table-body");

        body.replaceChildren();

        if (!filtered.length) {

            renderEmptyState();

        } else {

            const fragment =
                document.createDocumentFragment();

            filtered.forEach(user => {

                fragment.append(createUserRow(user));

            });

            body.append(fragment);

        }

        setText(

            "users-results",

            filtered.length +
            " de " +
            users.length +
            " usuarios encontrados"

        );

    }


    /* ========================================================
       15. MOSTRAR Y OCULTAR CONTRASEÑAS
       ======================================================== */

    function hidePasswords(container = document) {

        container.querySelectorAll(
            "[data-password-target]"
        ).forEach(button => {

            const input = $(button.dataset.passwordTarget);

            if (input) {
                input.type = "password";
            }

            button.textContent = "Mostrar";

            button.setAttribute(
                "aria-pressed",
                "false"
            );

            button.setAttribute(
                "aria-label",
                "Mostrar contraseña"
            );

        });

    }

    function setupPasswordVisibility() {

        document.querySelectorAll(
            "[data-password-target]"
        ).forEach(button => {

            button.addEventListener("click", () => {

                if (busy) return;

                const input =
                    $(button.dataset.passwordTarget);

                if (!input || input.disabled) return;

                const visible =
                    input.type === "password";

                input.type = visible
                    ? "text"
                    : "password";

                button.textContent = visible
                    ? "Ocultar"
                    : "Mostrar";

                button.setAttribute(
                    "aria-pressed",
                    String(visible)
                );

                button.setAttribute(
                    "aria-label",
                    visible
                        ? "Ocultar contraseña"
                        : "Mostrar contraseña"
                );

            });

        });

    }


    /* ========================================================
       16. GENERADOR CRIPTOGRÁFICO DE CONTRASEÑAS
       ======================================================== */

    function randomInteger(max) {

        if (
            !Number.isInteger(max) ||
            max < 1 ||
            max > 4294967296
        ) {

            throw new Error(
                "Rango aleatorio inválido."
            );

        }

        const buffer = new Uint32Array(1);

        const limit =
            Math.floor(4294967296 / max) * max;

        let value;

        do {

            crypto.getRandomValues(buffer);
            value = buffer[0];

        } while (value >= limit);

        return value % max;

    }

    function generatePassword(length = 20) {

        const lower = "abcdefghijkmnopqrstuvwxyz";
        const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        const numbers = "23456789";
        const symbols = "!@#$%&*+-_=?";

        const all =
            lower + upper + numbers + symbols;

        const pick = characters => {

            return characters[
                randomInteger(characters.length)
            ];

        };

        const password = [

            pick(lower),
            pick(upper),
            pick(numbers),
            pick(symbols)

        ];

        while (password.length < length) {

            password.push(pick(all));

        }

        // Mezcla Fisher-Yates con números criptográficos.

        for (let i = password.length - 1; i > 0; i--) {

            const j = randomInteger(i + 1);

            [password[i], password[j]] =
                [password[j], password[i]];

        }

        const result = password.join("");

        AUTH.validatePassword(result);

        return result;

    }

    function fillGeneratedPassword(
        passwordId,
        confirmationId
    ) {

        if (!ready || busy) return;

        try {

            const password = generatePassword();

            $(passwordId).value = password;
            $(confirmationId).value = password;

            $(passwordId).type = "text";
            $(confirmationId).type = "text";

            document.querySelectorAll(
                "[data-password-target]"
            ).forEach(button => {

                const target =
                    button.dataset.passwordTarget;

                if (
                    target === passwordId ||
                    target === confirmationId
                ) {

                    button.textContent = "Ocultar";

                    button.setAttribute(
                        "aria-pressed",
                        "true"
                    );

                    button.setAttribute(
                        "aria-label",
                        "Ocultar contraseña"
                    );

                }

            });

            updatePasswordMatch();

            showToast(
                "Contraseña generada. Consérvala de forma segura.",
                "success"
            );

        } catch (error) {

            showToast(error.message, "error");

        }

    }


    /* ========================================================
       17. COMPROBAR CONFIRMACIÓN DE CONTRASEÑA
       ======================================================== */

    function updatePasswordMatch() {

        const password = $("user-password").value;

        const confirmation =
            $("user-confirm-password").value;

        const message = $("new-password-match");

        if (!confirmation) {

            message.textContent = "";
            message.className = "";

            return;

        }

        const matches = password === confirmation;

        message.textContent = matches
            ? "Las contraseñas coinciden."
            : "Las contraseñas no coinciden.";

        message.className = matches
            ? "success"
            : "error";

    }

    function validatePasswordPair(
        password,
        confirmation
    ) {

        AUTH.validatePassword(password);

        if (password !== confirmation) {

            throw new Error(
                "Las contraseñas no coinciden."
            );

        }

    }


    /* ========================================================
       18. ABRIR FORMULARIO DE NUEVO USUARIO
       ======================================================== */

    function openNewUserForm() {

        if (!ready || busy) return;

        editingUserId = null;

        $("user-form").reset();

        $("user-id").value = "";
        $("user-status").value = "true";

        setText(
            "form-title",
            "Registrar nuevo usuario"
        );

        setText(
            "save-user-button",
            "Guardar usuario"
        );

        $("new-user-credentials").hidden = false;

        $("edit-credentials-information").hidden = true;

        clearMessage("form-message");

        hidePasswords($("user-form"));

        updatePasswordMatch();

        syncUserFormControls();

        $("user-form-card").hidden = false;

        $("user-form-card").scrollIntoView({
            behavior: "smooth",
            block: "start"
        });

        $("user-name").focus({
            preventScroll: true
        });

    }


    /* ========================================================
       19. ABRIR FORMULARIO DE EDICIÓN
       ======================================================== */

    function openEditUserForm(user) {

        if (!ready || busy) return;

        editingUserId = Number(user.id);

        $("user-form").reset();

        $("user-id").value = String(user.id);

        $("user-name").value = user.nombre || "";
        $("user-email").value = user.correo || "";
        $("user-code").value = user.codigo || "";
        $("user-role").value = user.rol || "";

        $("user-status").value =
            String(user.activo === true);

        setText("form-title", "Editar usuario");

        setText(
            "save-user-button",
            "Guardar cambios"
        );

        $("new-user-credentials").hidden = true;

        $("edit-credentials-information").hidden = false;

        clearMessage("form-message");

        hidePasswords($("user-form"));

        syncUserFormControls();

        $("user-form-card").hidden = false;

        $("user-form-card").scrollIntoView({
            behavior: "smooth",
            block: "start"
        });

        $("user-name").focus({
            preventScroll: true
        });

    }


    /* ========================================================
       20. CERRAR FORMULARIO
       ======================================================== */

    function closeUserForm(force = false) {

        if (busy && !force) return;

        $("user-form").reset();

        $("user-id").value = "";

        editingUserId = null;

        $("user-form-card").hidden = true;

        $("new-user-credentials").hidden = true;

        $("edit-credentials-information").hidden = true;

        hidePasswords($("user-form"));

        clearMessage("form-message");

        setText("new-password-match", "");

        if (!busy) {
            syncUserFormControls();
        }

    }


    /* ========================================================
       21. OBTENER DATOS DEL FORMULARIO
       ======================================================== */

    function getFormData() {

        return {

            nombre: $("user-name").value
                .trim()
                .replace(/\s+/g, " "),

            correo: $("user-email").value
                .trim()
                .toLowerCase(),

            codigo: $("user-code").value
                .trim()
                .toUpperCase(),

            rol: $("user-role").value,

            activo:
                $("user-status").value === "true"

        };

    }


    /* ========================================================
       22. VALIDAR DATOS ADMINISTRATIVOS
       ======================================================== */

    function validateUser(data, records, currentId = null) {

        if (
            data.nombre.length < 3 ||
            data.nombre.length > 120
        ) {

            throw new Error(
                "El nombre debe tener entre 3 y 120 caracteres."
            );

        }

        if (
            data.correo.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.correo)
        ) {

            throw new Error(
                "Introduce un correo electrónico válido."
            );

        }

        if (!ROLES.includes(data.rol)) {

            throw new Error(
                "Selecciona un perfil institucional válido."
            );

        }

        if (data.codigo.length > 40) {

            throw new Error(
                "El identificador no puede superar 40 caracteres."
            );

        }

        const others = records.filter(user => {

            return Number(user.id) !== Number(currentId);

        });

        const duplicateEmail = others.some(user => {

            return String(user.correo || "")
                .trim()
                .toLowerCase() === data.correo;

        });

        if (duplicateEmail) {

            throw new Error(
                "El correo electrónico ya está registrado."
            );

        }

        const duplicateCode =
            data.codigo &&
            others.some(user => {

                return normalizeText(user.codigo) ===
                    normalizeText(data.codigo);

            });

        if (duplicateCode) {

            throw new Error(
                "La matrícula o número de empleado ya existe."
            );

        }

        const otherCoordinator = others.some(user => {

            return (

                user.rol === "Coordinador" &&
                user.activo === true &&
                hasCredentials(user)

            );

        });

        const remainsCoordinator =

            data.rol === "Coordinador" &&
            data.activo === true;

        if (!otherCoordinator && !remainsCoordinator) {

            throw new Error(

                "Debe permanecer al menos un coordinador " +
                "activo con credenciales configuradas."

            );

        }

    }


    /* ========================================================
       23. PROTECCIÓN DEL ÚLTIMO COORDINADOR
       ======================================================== */

    function isLastUsableCoordinator(user, records) {

        if (
            user.rol !== "Coordinador" ||
            user.activo !== true ||
            !hasCredentials(user)
        ) return false;

        const coordinators = records.filter(record => {

            return (

                record.rol === "Coordinador" &&
                record.activo === true &&
                hasCredentials(record)

            );

        });

        return coordinators.length <= 1;

    }


    /* ========================================================
       24. FINALIZAR OPERACIONES
       ======================================================== */

    async function finishOperation(message, audited = true) {

        try {

            await loadUsers();

        } catch (error) {

            console.error(error);

            showToast(

                "El cambio se guardó, pero no se pudo " +
                "actualizar el directorio. Recarga la página.",

                "warning"

            );

            return;

        }

        if (!audited) {

            showToast(

                message +
                " No se pudo registrar la auditoría.",

                "warning"

            );

        } else {

            showToast(message, "success");

        }

    }


    /* ========================================================
       25. REGISTRAR O EDITAR USUARIO
       ======================================================== */

    async function saveUser(event) {

        event.preventDefault();

        if (!ready || busy) return;

        clearMessage("form-message");

        const id = editingUserId;

        const data = getFormData();

        let password = $("user-password").value;

        let confirmation =
            $("user-confirm-password").value;

        setBusy(true);

        $("save-user-button").classList.add("is-loading");

        try {

            await requireCoordinator();

            let records = await DB.usuarios.getAll();

            const original = id === null
                ? null
                : records.find(user =>
                    Number(user.id) === Number(id)
                );

            if (id !== null && !original) {

                throw new Error(
                    "El usuario seleccionado ya no existe."
                );

            }

            // Protección de la cuenta que inició sesión.

            if (original && isCurrentUser(original)) {

                if (
                    data.rol !== original.rol ||
                    data.activo !== true ||
                    data.correo !== original.correo
                ) {

                    throw new Error(

                        "No puedes modificar tu propio perfil, " +
                        "correo o estado administrativo."

                    );

                }

            }

            validateUser(data, records, id);

            const now = new Date().toISOString();

            let audited;

            if (id === null) {

                // Validar y derivar las credenciales.

                validatePasswordPair(
                    password,
                    confirmation
                );

                const credentials =
                    await AUTH.createPasswordCredentials(
                        password
                    );

                if (!hasCredentials(credentials)) {

                    throw new Error(
                        "No se pudieron generar las credenciales."
                    );

                }

                // Verificar nuevamente la sesión después
                // de la operación criptográfica.

                await requireCoordinator();

                records = await DB.usuarios.getAll();

                validateUser(data, records);

                const newUser = {

                    ...data,
                    ...credentials,

                    creadoEn: now,
                    actualizadoEn: now

                };

                const newId =
                    await DB.usuarios.add(newUser);

                audited = await registerAudit(

                    "usuario_creado",

                    {
                        ...data,
                        id: newId
                    },

                    {
                        rol: data.rol,
                        activo: data.activo,
                        credencialesConfiguradas: true
                    }

                );

                closeUserForm(true);

                await finishOperation(

                    "Usuario registrado correctamente.",

                    audited

                );

            } else {

                if (

                    isLastUsableCoordinator(
                        original,
                        records
                    ) &&

                    (
                        data.rol !== "Coordinador" ||
                        !data.activo
                    )

                ) {

                    throw new Error(

                        "No puedes retirar el acceso al " +
                        "último coordinador habilitado."

                    );

                }

                // Conservar las credenciales existentes.

                const updatedUser = {

                    ...original,
                    ...data,

                    id: original.id,
                    actualizadoEn: now

                };

                await DB.usuarios.update(updatedUser);

                audited = await registerAudit(

                    "usuario_actualizado",

                    updatedUser,

                    {

                        anterior:
                            administrativeData(original),

                        nuevo:
                            administrativeData(updatedUser)

                    }

                );

                if (isCurrentUser(updatedUser)) {

                    await requireCoordinator();

                    renderCurrentUser();

                }

                closeUserForm(true);

                await finishOperation(

                    "Usuario actualizado correctamente.",

                    audited

                );

            }

        } catch (error) {

            console.error("Error al guardar usuario:", error);

            if (!leaving) {

                const message =
                    error.name === "ConstraintError"

                        ? "El correo electrónico ya está registrado."

                        : error.message ||
                          "No se pudo guardar el usuario.";

                showMessage("form-message", message);

            }

        } finally {

            password = "";
            confirmation = "";

            $("save-user-button")
                .classList.remove("is-loading");

            setBusy(false);

        }

    }


    /* ========================================================
       26. ACTIVAR O DESACTIVAR USUARIO
       ======================================================== */

    async function toggleUserStatus(userId) {

        if (!ready || busy) return;

        setBusy(true);

        try {

            await requireCoordinator();

            const records = await DB.usuarios.getAll();

            const user = records.find(record => {

                return Number(record.id) === Number(userId);

            });

            if (!user) {

                throw new Error(
                    "El usuario ya no existe."
                );

            }

            if (isCurrentUser(user)) {

                throw new Error(
                    "No puedes desactivar tu propia cuenta."
                );

            }

            const newStatus = user.activo !== true;

            if (
                !newStatus &&
                isLastUsableCoordinator(user, records)
            ) {

                throw new Error(

                    "No puedes desactivar al último " +
                    "coordinador habilitado."

                );

            }

            const confirmed = window.confirm(

                "¿Deseas " +

                (newStatus ? "activar" : "desactivar") +

                " la cuenta de " +

                user.nombre + "?"

            );

            if (!confirmed) return;

            await requireCoordinator();

            const freshRecords =
                await DB.usuarios.getAll();

            const freshUser = freshRecords.find(record =>

                Number(record.id) === Number(userId)

            );

            if (
                !freshUser ||
                freshUser.activo !== user.activo
            ) {

                throw new Error(

                    "La cuenta cambió durante la operación. " +
                    "Actualiza el directorio."

                );

            }

            if (
                !newStatus &&
                isLastUsableCoordinator(
                    freshUser,
                    freshRecords
                )
            ) {

                throw new Error(
                    "Debe permanecer un coordinador habilitado."
                );

            }

            const updatedUser = {

                ...freshUser,

                activo: newStatus,

                actualizadoEn:
                    new Date().toISOString()

            };

            await DB.usuarios.update(updatedUser);

            const audited = await registerAudit(

                newStatus
                    ? "usuario_activado"
                    : "usuario_desactivado",

                updatedUser,

                {
                    estadoAnterior: freshUser.activo,
                    estadoNuevo: newStatus
                }

            );

            closeUserForm(true);

            await finishOperation(

                newStatus

                    ? "Cuenta activada correctamente."

                    : "Cuenta desactivada correctamente.",

                audited

            );

        } catch (error) {

            if (!leaving) {
                showToast(error.message, "error");
            }

        } finally {

            setBusy(false);

        }

    }


    /* ========================================================
       27. ELIMINAR USUARIO
       ======================================================== */

    async function deleteUser(userId) {

        if (!ready || busy) return;

        setBusy(true);

        try {

            await requireCoordinator();

            const records = await DB.usuarios.getAll();

            const user = records.find(record => {

                return Number(record.id) === Number(userId);

            });

            if (!user) {

                throw new Error(
                    "El usuario ya no existe."
                );

            }

            if (isCurrentUser(user)) {

                throw new Error(
                    "No puedes eliminar tu propia cuenta."
                );

            }

            if (isLastUsableCoordinator(user, records)) {

                throw new Error(

                    "No puedes eliminar al último " +
                    "coordinador habilitado."

                );

            }

            const confirmed = window.confirm(

                "¿Deseas eliminar permanentemente a " +

                user.nombre +

                "?\n\nEsta acción no se puede deshacer."

            );

            if (!confirmed) return;

            await requireCoordinator();

            const freshRecords =
                await DB.usuarios.getAll();

            const freshUser = freshRecords.find(record =>

                Number(record.id) === Number(userId)

            );

            if (!freshUser) {

                throw new Error(
                    "El usuario ya no existe."
                );

            }

            if (

                isCurrentUser(freshUser) ||

                isLastUsableCoordinator(
                    freshUser,
                    freshRecords
                )

            ) {

                throw new Error(
                    "No está permitido eliminar esta cuenta."
                );

            }

            await DB.usuarios.delete(freshUser.id);

            const audited = await registerAudit(

                "usuario_eliminado",

                freshUser,

                administrativeData(freshUser)

            );

            closeUserForm(true);

            await finishOperation(

                "Usuario eliminado correctamente.",

                audited

            );

        } catch (error) {

            if (!leaving) {
                showToast(error.message, "error");
            }

        } finally {

            setBusy(false);

        }

    }


    /* ========================================================
       28. MENÚ DE CUENTA PERSONAL
       ======================================================== */

    function closeAccountMenu() {

        $("account-menu").hidden = true;

        $("account-trigger").setAttribute(
            "aria-expanded",
            "false"
        );

    }

    function toggleAccountMenu() {

        if (!ready || busy) return;

        const open = $("account-menu").hidden;

        $("account-menu").hidden = !open;

        $("account-trigger").setAttribute(
            "aria-expanded",
            String(open)
        );

    }


    /* ========================================================
       29. CONTROL DE VENTANAS MODALES
       ======================================================== */

    function openDialog(id) {

        if (!ready || busy) return;

        closeAccountMenu();

        const dialog = $(id);

        if (!dialog.open) {

            dialog.showModal();

        }

    }

    function closeDialog(id, force = false) {

        if (busy && !force) return;

        const dialog = $(id);

        if (dialog.open) {
            dialog.close();
        }

    }

    function setupDialogs() {

        document.querySelectorAll(
            "[data-close-dialog]"
        ).forEach(button => {

            button.addEventListener("click", () => {

                closeDialog(
                    button.dataset.closeDialog
                );

            });

        });

        document.querySelectorAll(
            ".module-dialog"
        ).forEach(dialog => {

            dialog.addEventListener("cancel", event => {

                if (busy) {
                    event.preventDefault();
                }

            });

            dialog.addEventListener("click", event => {

                if (event.target !== dialog || busy) return;

                const rect =
                    dialog.getBoundingClientRect();

                const outside =

                    event.clientX < rect.left ||
                    event.clientX > rect.right ||
                    event.clientY < rect.top ||
                    event.clientY > rect.bottom;

                if (outside) {
                    dialog.close();
                }

            });

            dialog.addEventListener("close", () => {

                dialog.querySelectorAll("form")
                    .forEach(form => form.reset());

                hidePasswords(dialog);

                dialog.querySelectorAll(".form-message")
                    .forEach(message => {

                        message.textContent = "";

                        message.className =
                            "form-message";

                    });

            });

        });

    }


    /* ========================================================
       30. CONSULTAR PERFIL PERSONAL
       ======================================================== */

    async function openMyProfile() {

        if (!ready || busy) return;

        try {

            await requireCoordinator();

            const user = await DB.usuarios.getById(
                currentUser.id
            );

            if (!user) {

                throw new Error(
                    "No se pudo consultar tu cuenta."
                );

            }

            setText(
                "profile-avatar",
                getInitials(user.nombre)
            );

            setText("profile-name", user.nombre);
            setText("profile-role", user.rol);
            setText("profile-email", user.correo);

            setText(
                "profile-code",
                user.codigo || "Sin asignar"
            );

            setText(
                "profile-status",
                user.activo ? "Activo" : "Inactivo"
            );

            setText(
                "profile-created",
                formatDate(user.creadoEn)
            );

            setText(
                "profile-password-date",
                formatDate(user.passwordUpdatedAt)
            );

            openDialog("profile-dialog");

        } catch (error) {

            if (!leaving) {
                showToast(error.message, "error");
            }

        }

    }


    /* ========================================================
       31. ADMINISTRAR CREDENCIALES DE OTROS USUARIOS
       ======================================================== */

    function openResetPassword(user) {

        if (!ready || busy) return;

        if (isCurrentUser(user)) {

            openChangePassword();

            return;

        }

        $("reset-password-form").reset();

        $("reset-user-id").value = String(user.id);

        setText("reset-user-name", user.nombre);

        setText("reset-user-email", user.correo);

        setText(

            "reset-password-title",

            hasCredentials(user)

                ? "Restablecer contraseña"

                : "Asignar contraseña"

        );

        clearMessage("reset-password-message");

        hidePasswords($("reset-password-dialog"));

        openDialog("reset-password-dialog");

        $("reset-password").focus();

    }


    /* ========================================================
       32. GUARDAR NUEVAS CREDENCIALES
       ======================================================== */

    async function saveResetPassword(event) {

        event.preventDefault();

        if (!ready || busy) return;

        clearMessage("reset-password-message");

        const userId = Number(
            $("reset-user-id").value
        );

        let password = $("reset-password").value;

        let confirmation =
            $("reset-confirm-password").value;

        setBusy(true);

        $("save-reset-password-button")
            .classList.add("is-loading");

        try {

            await requireCoordinator();

            if (
                !Number.isSafeInteger(userId) ||
                userId < 1
            ) {

                throw new Error(
                    "Usuario seleccionado inválido."
                );

            }

            if (Number(currentUser.id) === userId) {

                throw new Error(

                    "Para cambiar tu contraseña utiliza " +
                    "la opción de tu cuenta personal."

                );

            }

            const target = await DB.usuarios.getById(
                userId
            );

            if (!target) {

                throw new Error(
                    "El usuario ya no existe."
                );

            }

            validatePasswordPair(
                password,
                confirmation
            );

            // auth.js administra la derivación criptográfica
            // y el registro de esta operación.

            const result = await AUTH.setUserPassword(
                userId,
                password
            );

            $("reset-password-form").reset();

            closeDialog("reset-password-dialog", true);

            await finishOperation(

                "Credenciales actualizadas correctamente.",

                result?.auditoriaRegistrada !== false

            );

        } catch (error) {

            if (!leaving) {

                showMessage(

                    "reset-password-message",

                    error.message ||
                    "No se pudo actualizar la contraseña."

                );

            }

        } finally {

            password = "";
            confirmation = "";

            $("save-reset-password-button")
                .classList.remove("is-loading");

            setBusy(false);

        }

    }


    /* ========================================================
       33. CAMBIAR CONTRASEÑA PERSONAL
       ======================================================== */

    function openChangePassword() {

        if (!ready || busy) return;

        $("change-password-form").reset();

        clearMessage("change-password-message");

        hidePasswords($("change-password-dialog"));

        openDialog("change-password-dialog");

        $("current-password").focus();

    }

    async function saveChangePassword(event) {

        event.preventDefault();

        if (!ready || busy) return;

        clearMessage("change-password-message");

        let oldPassword =
            $("current-password").value;

        let newPassword =
            $("new-password").value;

        let confirmation =
            $("confirm-new-password").value;

        setBusy(true);

        $("save-change-password-button")
            .classList.add("is-loading");

        try {

            await requireCoordinator();

            if (!oldPassword) {

                throw new Error(
                    "Introduce tu contraseña actual."
                );

            }

            validatePasswordPair(
                newPassword,
                confirmation
            );

            if (oldPassword === newPassword) {

                throw new Error(

                    "La nueva contraseña debe ser " +
                    "diferente de la actual."

                );

            }

            await AUTH.changePassword(

                oldPassword,

                newPassword

            );

            $("change-password-form").reset();

            closeDialog("change-password-dialog", true);

            // Obligar a iniciar sesión nuevamente.

            try {

                await AUTH.logout();

            } catch (error) {

                console.error(
                    "Error al finalizar sesión:",
                    error
                );

            }

            returnToLogin();

        } catch (error) {

            if (!leaving) {

                showMessage(

                    "change-password-message",

                    error.message ||
                    "No se pudo cambiar la contraseña."

                );

            }

        } finally {

            oldPassword = "";
            newPassword = "";
            confirmation = "";

            $("save-change-password-button")
                .classList.remove("is-loading");

            if (!leaving) {

                setBusy(false);

            }

        }

    }


    /* ========================================================
       34. ACCIONES DEL DIRECTORIO
       ======================================================== */

    async function handleTableAction(event) {

        const button = event.target.closest(
            "button[data-action]"
        );

        if (
            !button ||
            button.disabled ||
            !ready ||
            busy
        ) return;

        const id = Number(button.dataset.id);

        if (!Number.isSafeInteger(id) || id < 1) return;

        const action = button.dataset.action;

        if (action === "toggle") {

            await toggleUserStatus(id);

            return;

        }

        if (action === "delete") {

            await deleteUser(id);

            return;

        }

        try {

            await requireCoordinator();

            const user = await DB.usuarios.getById(id);

            if (!user) {

                throw new Error(
                    "El usuario seleccionado ya no existe."
                );

            }

            if (busy || leaving) return;

            if (action === "edit") {

                openEditUserForm(user);

            } else if (action === "credentials") {

                openResetPassword(user);

            }

        } catch (error) {

            if (!leaving) {

                showToast(error.message, "error");

            }

        }

    }


    /* ========================================================
       35. CERRAR SESIÓN
       ======================================================== */

    function openLogoutDialog() {

        if (!ready || busy) return;

        openDialog("logout-dialog");

    }

    async function logout() {

        if (!ready || busy) return;

        setBusy(true);

        $("confirm-logout-button")
            .classList.add("is-loading");

        try {

            await AUTH.logout();

            closeDialog("logout-dialog", true);

            closeUserForm(true);

            returnToLogin();

        } catch (error) {

            closeDialog("logout-dialog", true);

            showSessionError(

                "No se pudo confirmar el cierre de sesión. " +
                "Cierra esta pestaña antes de continuar."

            );

            console.error(error);

        } finally {

            $("confirm-logout-button")
                .classList.remove("is-loading");

            if (!leaving) {
                setBusy(false);
            }

        }

    }


    /* ========================================================
       36. NAVEGACIÓN LATERAL
       ======================================================== */

    function closeSidebar() {

        $("sidebar").classList.remove("open");

        $("menu-toggle").setAttribute(
            "aria-expanded",
            "false"
        );

    }

    function setupSidebar() {

        $("menu-toggle").addEventListener("click", () => {

            const open =
                $("sidebar").classList.toggle("open");

            $("menu-toggle").setAttribute(
                "aria-expanded",
                String(open)
            );

        });

        document.querySelectorAll(
            ".disabled-link"
        ).forEach(link => {

            link.setAttribute(
                "aria-disabled",
                "true"
            );

            link.addEventListener("click", event => {

                event.preventDefault();

                showToast(

                    "Este módulo todavía está en desarrollo.",

                    "warning"

                );

            });

        });

        document.addEventListener("click", event => {

            const sidebar = $("sidebar");

            const toggle = $("menu-toggle");

            if (

                window.innerWidth <= 720 &&

                sidebar.classList.contains("open") &&

                !sidebar.contains(event.target) &&

                !toggle.contains(event.target)

            ) {

                closeSidebar();

            }

            if (

                !event.target.closest(".account-container")

            ) {

                closeAccountMenu();

            }

        });

    }


    /* ========================================================
       37. CONFIGURAR EVENTOS
       ======================================================== */

    function setupEvents() {

        $("new-user-button").addEventListener(

            "click",

            openNewUserForm

        );

        $("close-form-button").addEventListener(

            "click",

            () => closeUserForm()

        );

        $("cancel-user-button").addEventListener(

            "click",

            () => closeUserForm()

        );

        $("user-form").addEventListener(

            "submit",

            saveUser

        );

        $("refresh-users-button").addEventListener(

            "click",

            refreshUsers

        );

        $("user-search").addEventListener(

            "input",

            renderUsers

        );

        [
            "role-filter",
            "status-filter",
            "credentials-filter"

        ].forEach(id => {

            $(id).addEventListener(

                "change",

                renderUsers

            );

        });

        $("users-table-body").addEventListener(

            "click",

            handleTableAction

        );

        $("account-trigger").addEventListener(

            "click",

            toggleAccountMenu

        );

        $("my-profile-button").addEventListener(

            "click",

            openMyProfile

        );

        $("change-password-button").addEventListener(

            "click",

            openChangePassword

        );

        $("logout-button").addEventListener(

            "click",

            openLogoutDialog

        );

        $("sidebar-logout-button").addEventListener(

            "click",

            openLogoutDialog

        );

        $("confirm-logout-button").addEventListener(

            "click",

            logout

        );

        $("reset-password-form").addEventListener(

            "submit",

            saveResetPassword

        );

        $("change-password-form").addEventListener(

            "submit",

            saveChangePassword

        );

        $("generate-password-button").addEventListener(

            "click",

            () => fillGeneratedPassword(

                "user-password",

                "user-confirm-password"

            )

        );

        $("generate-reset-password-button")
            .addEventListener(

                "click",

                () => fillGeneratedPassword(

                    "reset-password",

                    "reset-confirm-password"

                )

            );

        $("user-password").addEventListener(

            "input",

            updatePasswordMatch

        );

        $("user-confirm-password").addEventListener(

            "input",

            updatePasswordMatch

        );

        document.addEventListener("keydown", event => {

            if (event.key !== "Escape" || busy) return;

            if (document.querySelector("dialog[open]")) {

                return;

            }

            closeAccountMenu();

            closeSidebar();

        });

        window.addEventListener("focus", checkSession);

        document.addEventListener(

            "visibilitychange",

            () => {

                if (!document.hidden) {

                    checkSession();

                }

            }

        );

        window.addEventListener("pageshow", event => {

            if (event.persisted) {

                $("protected-app").hidden = true;

                window.location.reload();

            }

        });

        setupPasswordVisibility();

        setupDialogs();

        setupSidebar();

    }


    /* ========================================================
       38. VERIFICAR DEPENDENCIAS
       ======================================================== */

    function validateDependencies() {

        if (!DB) {

            throw new Error(
                "No se encontró database.js."
            );

        }

        if (!AUTH) {

            throw new Error(
                "No se encontró auth.js."
            );

        }

        const methods = [

            "getCurrentUser",
            "logout",
            "validatePassword",
            "createPasswordCredentials",
            "setUserPassword",
            "changePassword"

        ];

        methods.forEach(method => {

            if (typeof AUTH[method] !== "function") {

                throw new Error(

                    "Falta la función EscuelaAuth." +

                    method

                );

            }

        });

        if (

            !window.crypto ||
            !window.crypto.subtle ||
            !window.crypto.getRandomValues

        ) {

            throw new Error(

                "El navegador no permite las operaciones " +

                "criptográficas necesarias."

            );

        }

    }


    /* ========================================================
       39. INICIALIZAR PORTAL
       ======================================================== */

    async function initialize() {

        ready = false;

        $("protected-app").hidden = true;

        $("session-loading").hidden = false;

        $("session-return-link").hidden = true;

        try {

            validateDependencies();

            setupEvents();

            setText(

                "session-loading-message",

                "Conectando con la base de datos local..."

            );

            await DB.open();

            setText(

                "session-loading-message",

                "Comprobando permisos institucionales..."

            );

            await requireCoordinator();

            renderCurrentUser();

            ready = true;

            await loadUsers();

            updateDatabaseStatus(

                "ready",

                "Base local disponible"

            );

            setBusy(false);

            $("session-loading").hidden = true;

            $("protected-app").hidden = false;

            startSessionMonitoring();

            console.log(

                "Portal de Coordinación iniciado correctamente."

            );

            showToast(

                "Bienvenido, " + currentUser.nombre + ".",

                "success"

            );

        } catch (error) {

            console.error(

                "Error al iniciar Coordinación:",

                error

            );

            ready = false;

            if (!leaving) {

                showSessionError(

                    error.message ||

                    "No se pudo iniciar el portal."

                );

            }

        }

    }


    /* ========================================================
       40. ARRANQUE DEL MÓDULO
       ======================================================== */

    document.addEventListener(

        "DOMContentLoaded",

        initialize

    );

})();
