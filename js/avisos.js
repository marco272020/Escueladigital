
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: avisos.js
   MÓDULO: AVISOS INSTITUCIONALES
   ============================================================ */

(function () {
    "use strict";

    /* ========================================================
       1. DEPENDENCIAS Y CONFIGURACIÓN
       ======================================================== */

    const DB = window.EscuelaDB;
    const AUTH = window.EscuelaAuth;

    const PAGE_SIZE = 12;
    const SESSION_CHECK_INTERVAL = 30000;

    const ROLES = [
        "Coordinador",
        "Vinculación",
        "Administración",
        "Docente",
        "Alumno"
    ];

    const CATEGORIES = [
        "General",
        "Académico",
        "Administrativo",
        "Becas",
        "Convocatorias",
        "Servicio social",
        "Prácticas profesionales",
        "Titulación",
        "Tutorías",
        "Eventos",
        "Mantenimiento"
    ];

    const PRIORITIES = {
        normal: "Normal",
        importante: "Importante",
        urgente: "Urgente"
    };

    const PRIORITY_WEIGHT = {
        normal: 1,
        importante: 2,
        urgente: 3
    };

    const STATUS_LABELS = {
        publicado: "Publicado",
        borrador: "Borrador",
        archivado: "Archivado",
        vencido: "Vencido"
    };

    const ROLE_LABELS = {
        Todos: "Toda la comunidad",
        Coordinador: "Coordinadores",
        Vinculación: "Vinculación",
        Administración: "Administración",
        Docente: "Docentes",
        Alumno: "Alumnos"
    };

    const $ = id => document.getElementById(id);

    let currentUser = null;
    let notices = [];

    let currentPage = 1;
    let editingNoticeId = null;
    let editingSnapshot = null;
    let detailNoticeId = null;
    let pendingAction = null;

    let ready = false;
    let busy = false;
    let leaving = false;
    let sessionChecking = false;
    let sessionTimer = null;
    let toastTimer = null;

    const disabledControls = new Map();


    /* ========================================================
       2. FUNCIONES AUXILIARES
       ======================================================== */

    function setText(id, value) {
        const element = $(id);

        if (element) {
            element.textContent = value ?? "";
        }
    }

    function createElement(tag, className = "", text = null) {
        const element = document.createElement(tag);

        if (className) {
            element.className = className;
        }

        if (text !== null) {
            element.textContent = String(text);
        }

        return element;
    }

    function normalizeText(value) {
        return String(value ?? "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();
    }

    function slug(value) {
        return normalizeText(value)
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
    }

    function getInitials(name) {
        const parts = String(name || "Escuela Digital")
            .trim()
            .split(/\s+/)
            .filter(Boolean);

        return parts
            .slice(0, 2)
            .map(part => part.charAt(0))
            .join("")
            .toUpperCase() || "ED";
    }

    function localToday() {
        const now = new Date();

        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, "0");
        const day = String(now.getDate()).padStart(2, "0");

        return `${year}-${month}-${day}`;
    }

    function parseDate(value) {
        if (!value) {
            return null;
        }

        let date;

        if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
            const [year, month, day] = String(value)
                .split("-")
                .map(Number);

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

    function formatDate(value, includeTime = false) {
        const date = parseDate(value);

        if (!date) {
            return "Sin registrar";
        }

        const options = {
            day: "2-digit",
            month: "short",
            year: "numeric"
        };

        if (includeTime) {
            options.hour = "2-digit";
            options.minute = "2-digit";
        }

        return new Intl.DateTimeFormat("es-MX", options)
            .format(date);
    }

    function dateTimestamp(value) {
        return parseDate(value)?.getTime() || 0;
    }

    function getErrorMessage(error) {
        return error instanceof Error
            ? error.message
            : "Ocurrió un error inesperado.";
    }

    function getNoticeById(id) {
        return notices.find(
            notice => String(notice.id) === String(id)
        );
    }


    /* ========================================================
       3. NORMALIZACIÓN DE REGISTROS
       ======================================================== */

    function normalizeNotice(record) {
        const recipients = Array.isArray(record.destinatarios)
            ? record.destinatarios.filter(
                role => role === "Todos" || ROLES.includes(role)
            )
            : [];

        let audience = [...new Set(recipients)];

        if (audience.includes("Todos")) {
            audience = ["Todos"];
        }

        const validStatus = [
            "publicado",
            "borrador",
            "archivado"
        ].includes(record.estado);

        return {
            ...record,

            titulo: String(record.titulo || "Sin título"),

            contenido: String(
                record.contenido ??
                record.descripcion ??
                record.mensaje ??
                ""
            ),

            categoria: CATEGORIES.includes(record.categoria)
                ? record.categoria
                : "General",

            prioridad: Object.hasOwn(
                PRIORITIES,
                record.prioridad
            )
                ? record.prioridad
                : "normal",

            estado: validStatus
                ? record.estado
                : "borrador",

            destinatarios: audience,

            destacado: record.destacado === true,

            fecha: record.fecha || record.creadoEn || null,

            fechaPublicacion:
                record.fechaPublicacion || null,

            fechaVencimiento:
                record.fechaVencimiento || "",

            autorNombre:
                record.autorNombre ||
                (
                    typeof record.autor === "string"
                        ? record.autor
                        : "Autor no registrado"
                ),

            autorRol: record.autorRol || "",

            actualizadoEn: record.actualizadoEn || null
        };
    }


    /* ========================================================
       4. ESTADOS Y VENCIMIENTO
       ======================================================== */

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

        return dateTimestamp(expiration) < Date.now();
    }

    function getEffectiveStatus(notice) {
        if (notice.estado === "archivado") {
            return "archivado";
        }

        if (notice.estado === "borrador") {
            return "borrador";
        }

        if (
            notice.estado === "publicado" &&
            isExpired(notice)
        ) {
            return "vencido";
        }

        return notice.estado;
    }

    function isPublished(notice) {
        return getEffectiveStatus(notice) === "publicado";
    }

    function getAudienceLabel(audience) {
        if (!Array.isArray(audience) || !audience.length) {
            return "Sin destinatarios configurados";
        }

        return audience
            .map(role => ROLE_LABELS[role] || role)
            .join(", ");
    }


    /* ========================================================
       5. MENSAJES Y NOTIFICACIONES
       ======================================================== */

    function showToast(message, type = "success") {
        const toast = $("toast");

        clearTimeout(toastTimer);

        toast.textContent = message;
        toast.className = `toast show ${type}`;

        toastTimer = setTimeout(() => {
            toast.className = "toast";
            toast.textContent = "";
        }, 4500);
    }

    function showPageMessage(message = "", type = "info") {
        const element = $("notices-message");

        element.textContent = message;
        element.className = `notices-message ${type}`;
        element.hidden = !message;
    }

    function showFormMessage(id, message = "", type = "error") {
        const element = $(id);

        element.textContent = message;
        element.className = `form-message ${type}`;
    }

    function setDatabaseStatus(message, state = "") {
        setText("db-status", message);
        $("db-dot").className = `status-dot ${state}`;
    }


    /* ========================================================
       6. CONTROL DE PROCESAMIENTO
       ======================================================== */

    function setBusy(value, button = null) {
        busy = value;

        if (value) {
            disabledControls.clear();

            const controls = document.querySelectorAll(
                "#protected-app button, " +
                "#protected-app input, " +
                "#protected-app select, " +
                ".module-dialog button, " +
                ".module-dialog input, " +
                ".module-dialog select, " +
                ".module-dialog textarea"
            );

            controls.forEach(control => {
                disabledControls.set(
                    control,
                    control.disabled
                );

                control.disabled = true;
            });

            if (button) {
                button.classList.add("is-loading");
            }

        } else {
            disabledControls.forEach((previous, control) => {
                control.disabled = previous;
            });

            disabledControls.clear();

            document.querySelectorAll(".is-loading")
                .forEach(element => {
                    element.classList.remove("is-loading");
                });

            if (!leaving) {
                syncAudienceControls();
                updatePaginationControls();
            }
        }
    }


    /* ========================================================
       7. CONTROL DE SESIÓN
       ======================================================== */

    function clearSensitiveData() {
        notices = [];
        currentUser = null;
        editingNoticeId = null;
        editingSnapshot = null;
        detailNoticeId = null;
        pendingAction = null;

        $("notice-form").reset();
        $("change-password-form").reset();

        resetPasswordVisibility();

        $("notices-grid").replaceChildren();

        [
            "detail-title",
            "detail-content",
            "detail-author",
            "detail-date",
            "detail-audience",
            "detail-publication",
            "detail-expiration",
            "detail-updated",
            "notice-confirm-name",
            "notice-confirm-message",
            "notice-confirm-description",
            "profile-name",
            "profile-email",
            "profile-code",
            "profile-role",
            "profile-status",
            "profile-created",
            "profile-password-date"
        ].forEach(id => setText(id, ""));

        [
            "total-notices",
            "published-notices",
            "draft-notices",
            "archived-notices",
            "expired-notices"
        ].forEach(id => setText(id, "—"));

        document.querySelectorAll("dialog[open]")
            .forEach(dialog => dialog.close());
    }

    function showSessionError(message) {
        leaving = true;
        ready = false;

        clearInterval(sessionTimer);

        $("protected-app").hidden = true;

        clearSensitiveData();

        $("session-loading").hidden = false;
        $("session-loading").classList.add("error");

        setText("session-loading-message", message);

        $("session-return-link").hidden = false;
    }

    function returnToLogin() {
        leaving = true;
        ready = false;

        clearInterval(sessionTimer);

        $("protected-app").hidden = true;

        clearSensitiveData();

        window.location.replace("../index.html");
    }

    async function requireCoordinator() {
        const user = await AUTH.getCurrentUser();

        if (!user || user.rol !== "Coordinador") {
            showSessionError(
                "Tu sesión no es válida o ha finalizado. " +
                "Inicia sesión nuevamente como Coordinador."
            );

            throw new Error("Sesión institucional no válida.");
        }

        currentUser = user;

        return user;
    }

    async function checkSession() {
        if (
            !ready ||
            busy ||
            leaving ||
            sessionChecking
        ) {
            return;
        }

        sessionChecking = true;

        try {
            await requireCoordinator();

            renderCurrentUser();
            renderStatistics();
            renderNotices();

        } catch (error) {
            if (!leaving) {
                showSessionError(
                    "No fue posible verificar tu sesión. " +
                    getErrorMessage(error)
                );
            }

        } finally {
            sessionChecking = false;
        }
    }


    /* ========================================================
       8. INFORMACIÓN DEL USUARIO ACTUAL
       ======================================================== */

    function renderCurrentUser() {
        if (!currentUser) {
            return;
        }

        const initials = getInitials(currentUser.nombre);

        setText("sidebar-user-avatar", initials);
        setText("sidebar-user-name", currentUser.nombre);

        setText("current-user-avatar", initials);
        setText("current-user-name", currentUser.nombre);

        setText("account-menu-name", currentUser.nombre);
        setText("account-menu-email", currentUser.correo);

        setText("notice-author-name", currentUser.nombre);
        setText("notice-author-role", currentUser.rol);
    }


    /* ========================================================
       9. REGISTRO DE AUDITORÍA
       ======================================================== */

    async function registerAudit(action, notice, details = {}) {
        try {
            await DB.auditoria.add({
                accion: action,
                modulo: "Avisos",

                actorId: currentUser.id,
                actor: currentUser.correo,
                actorNombre: currentUser.nombre,
                actorRol: currentUser.rol,

                avisoId: notice.id,
                avisoTitulo: notice.titulo,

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

    function auditNoticeData(notice) {
        return {
            titulo: notice.titulo,
            categoria: notice.categoria,
            prioridad: notice.prioridad,
            estado: notice.estado,
            destinatarios: notice.destinatarios,
            destacado: notice.destacado,
            fechaVencimiento: notice.fechaVencimiento
        };
    }


    /* ========================================================
       10. CONSULTA DE AVISOS
       ======================================================== */

    async function loadNotices() {
        const grid = $("notices-grid");

        grid.setAttribute("aria-busy", "true");

        try {
            const records = await DB.avisos.getAll();

            notices = records.map(normalizeNotice);

            renderStatistics();
            renderNotices();

            setDatabaseStatus(
                "Base de datos conectada",
                "ready"
            );

        } finally {
            grid.setAttribute("aria-busy", "false");
        }
    }

    async function refreshNotices() {
        if (busy || leaving || sessionChecking) {
            return;
        }

        setBusy(true, $("refresh-notices-button"));

        showPageMessage();

        try {
            await requireCoordinator();
            await loadNotices();

            showToast("Avisos actualizados correctamente.");

        } catch (error) {
            if (!leaving) {
                showPageMessage(
                    "No fue posible actualizar los avisos. " +
                    "Los datos mostrados podrían estar desactualizados. " +
                    getErrorMessage(error),
                    "error"
                );

                setDatabaseStatus(
                    "Error de actualización",
                    "error"
                );
            }

        } finally {
            setBusy(false);
        }
    }


    /* ========================================================
       11. ESTADÍSTICAS
       ======================================================== */

    function renderStatistics() {
        const counts = {
            publicado: 0,
            borrador: 0,
            archivado: 0,
            vencido: 0
        };

        notices.forEach(notice => {
            const status = getEffectiveStatus(notice);

            if (Object.hasOwn(counts, status)) {
                counts[status]++;
            }
        });

        setText("total-notices", notices.length);
        setText("published-notices", counts.publicado);
        setText("draft-notices", counts.borrador);
        setText("archived-notices", counts.archivado);
        setText("expired-notices", counts.vencido);
    }


    /* ========================================================
       12. FILTROS Y ORDENAMIENTO
       ======================================================== */

    function getFilteredNotices() {
        const search = normalizeText($("notice-search").value);

        const category = $("category-filter").value;
        const status = $("status-filter").value;
        const priority = $("priority-filter").value;
        const audience = $("audience-filter").value;
        const sort = $("notice-sort").value;

        const filtered = notices.filter(notice => {
            const searchable = normalizeText([
                notice.titulo,
                notice.contenido,
                notice.categoria,
                notice.autorNombre
            ].join(" "));

            const matchesSearch =
                !search || searchable.includes(search);

            const matchesCategory =
                !category || notice.categoria === category;

            const matchesStatus =
                !status ||
                getEffectiveStatus(notice) === status;

            const matchesPriority =
                !priority || notice.prioridad === priority;

            let matchesAudience = true;

            if (audience === "Todos") {
                matchesAudience =
                    notice.destinatarios.includes("Todos");

            } else if (audience) {
                matchesAudience =
                    notice.destinatarios.includes("Todos") ||
                    notice.destinatarios.includes(audience);
            }

            return (
                matchesSearch &&
                matchesCategory &&
                matchesStatus &&
                matchesPriority &&
                matchesAudience
            );
        });

        filtered.sort((a, b) => {
            const pinnedA = Number(
                a.destacado && isPublished(a)
            );

            const pinnedB = Number(
                b.destacado && isPublished(b)
            );

            if (pinnedA !== pinnedB) {
                return pinnedB - pinnedA;
            }

            switch (sort) {
                case "oldest":
                    return dateTimestamp(a.fecha) -
                        dateTimestamp(b.fecha);

                case "priority":
                    return (
                        PRIORITY_WEIGHT[b.prioridad] -
                        PRIORITY_WEIGHT[a.prioridad]
                    ) || (
                        dateTimestamp(b.fecha) -
                        dateTimestamp(a.fecha)
                    );

                case "title":
                    return a.titulo.localeCompare(
                        b.titulo,
                        "es",
                        { sensitivity: "base" }
                    );

                default:
                    return dateTimestamp(b.fecha) -
                        dateTimestamp(a.fecha);
            }
        });

        return filtered;
    }

    function clearFilters() {
        $("notice-search").value = "";
        $("category-filter").value = "";
        $("status-filter").value = "";
        $("priority-filter").value = "";
        $("audience-filter").value = "";
        $("notice-sort").value = "recent";

        currentPage = 1;

        renderNotices();
    }


    /* ========================================================
       13. ETIQUETAS VISUALES
       ======================================================== */

    function createCategoryBadge(category) {
        return createElement(
            "span",
            `notice-category-badge category-${slug(category)}`,
            category
        );
    }

    function createPriorityBadge(priority) {
        return createElement(
            "span",
            `notice-priority-badge priority-${priority}`,
            PRIORITIES[priority]
        );
    }

    function createStatusBadge(status) {
        return createElement(
            "span",
            `notice-status-badge status-${status}`,
            STATUS_LABELS[status] || status
        );
    }

    function createActionButton(label, action, handler) {
        const button = createElement(
            "button",
            `notice-action-button action-${action}`,
            label
        );

        button.type = "button";
        button.disabled = busy;

        button.addEventListener("click", () => {
            if (!busy && !leaving) {
                handler();
            }
        });

        return button;
    }


    /* ========================================================
       14. CONSTRUCCIÓN DE TARJETAS
       ======================================================== */

    function createNoticeCard(notice) {
        const status = getEffectiveStatus(notice);

        const card = createElement(
            "article",
            `notice-card priority-${notice.prioridad}`
        );

        const statusClasses = {
            borrador: "is-draft",
            archivado: "is-archived",
            vencido: "is-expired"
        };

        if (statusClasses[status]) {
            card.classList.add(statusClasses[status]);
        }

        if (notice.destacado && isPublished(notice)) {
            card.classList.add("is-pinned");
        }

        /* Encabezado */

        const header = createElement(
            "div",
            "notice-card-header"
        );

        const badges = createElement(
            "div",
            "notice-card-badges"
        );

        badges.append(
            createCategoryBadge(notice.categoria),
            createPriorityBadge(notice.prioridad),
            createStatusBadge(status)
        );

        if (notice.destacado && isPublished(notice)) {
            badges.append(
                createElement(
                    "span",
                    "notice-pinned-badge",
                    "Destacado"
                )
            );
        }

        const icon = createElement(
            "div",
            "notice-card-icon",
            notice.prioridad === "urgente" ? "!" : "▤"
        );

        icon.setAttribute("aria-hidden", "true");

        header.append(badges, icon);


        /* Contenido */

        const body = createElement(
            "div",
            "notice-card-body"
        );

        const title = createElement(
            "h3",
            "notice-card-title",
            notice.titulo
        );

        const description = createElement(
            "p",
            "notice-card-description",
            notice.contenido
        );

        body.append(title, description);


        /* Destinatarios */

        const audience = createElement(
            "div",
            "notice-card-audience"
        );

        audience.append(
            createElement(
                "span",
                "notice-card-audience-label",
                "Destinatarios"
            )
        );

        const audienceList = createElement(
            "div",
            "notice-card-audience-list"
        );

        if (!notice.destinatarios.length) {
            audienceList.append(
                createElement(
                    "span",
                    "notice-audience-badge",
                    "Sin configurar"
                )
            );
        }

        notice.destinatarios.forEach(role => {
            audienceList.append(
                createElement(
                    "span",
                    "notice-audience-badge" +
                    (role === "Todos" ? " audience-all" : ""),
                    ROLE_LABELS[role] || role
                )
            );
        });

        audience.append(audienceList);
        body.append(audience);


        /* Autor */

        const author = createElement(
            "div",
            "notice-card-author"
        );

        const avatar = createElement(
            "div",
            "notice-author-avatar",
            getInitials(notice.autorNombre)
        );

        const authorInformation = createElement(
            "div",
            "notice-card-author-information"
        );

        authorInformation.append(
            createElement(
                "strong",
                "",
                notice.autorNombre
            ),

            createElement(
                "small",
                "",
                formatDate(
                    notice.fechaPublicacion || notice.fecha
                )
            )
        );

        author.append(avatar, authorInformation);
        body.append(author);


        /* Vencimiento */

        if (notice.fechaVencimiento) {
            const expiration = createElement(
                "div",
                "notice-card-expiration" +
                (status === "vencido" ? " expired" : ""),
                "Vigencia: " +
                formatDate(notice.fechaVencimiento)
            );

            body.append(expiration);
        }


        /* Acciones */

        const footer = createElement(
            "div",
            "notice-card-footer"
        );

        const actions = createElement(
            "div",
            "notice-card-actions"
        );

        actions.append(
            createActionButton(
                "Ver aviso",
                "view",
                () => openNoticeDetail(notice.id)
            ),

            createActionButton(
                "Editar",
                "edit",
                () => openNoticeEditor(notice.id)
            )
        );

        if (status === "borrador") {
            actions.append(
                createActionButton(
                    "Publicar",
                    "publish",
                    () => requestNoticeAction(
                        "publish",
                        notice.id
                    )
                )
            );
        }

        if (status === "publicado") {
            actions.append(
                createActionButton(
                    notice.destacado ? "Desfijar" : "Fijar",
                    notice.destacado ? "unpin" : "pin",
                    () => requestNoticeAction(
                        "toggle-pin",
                        notice.id
                    )
                )
            );
        }

        if (status !== "archivado") {
            actions.append(
                createActionButton(
                    "Archivar",
                    "archive",
                    () => requestNoticeAction(
                        "archive",
                        notice.id
                    )
                )
            );
        }

        if (status === "archivado") {
            actions.append(
                createActionButton(
                    "Restaurar",
                    "restore",
                    () => requestNoticeAction(
                        "restore",
                        notice.id
                    )
                )
            );
        }

        if (status === "vencido") {
            actions.append(
                createActionButton(
                    "Renovar",
                    "edit",
                    () => openNoticeEditor(notice.id)
                )
            );
        }

        actions.append(
            createActionButton(
                "Eliminar",
                "delete",
                () => requestNoticeAction(
                    "delete",
                    notice.id
                )
            )
        );

        footer.append(actions);

        card.append(header, body, footer);

        return card;
    }


    /* ========================================================
       15. ESTADOS VACÍOS
       ======================================================== */

    function renderEmptyState(hasRecords) {
        const container = createElement(
            "div",
            "notices-empty-state"
        );

        const icon = createElement(
            "div",
            "notices-empty-icon",
            "▤"
        );

        icon.setAttribute("aria-hidden", "true");

        container.append(
            icon,

            createElement(
                "h3",
                "",
                hasRecords
                    ? "No se encontraron avisos"
                    : "Aún no hay avisos institucionales"
            ),

            createElement(
                "p",
                "",
                hasRecords
                    ? "Prueba con otros filtros o términos de búsqueda."
                    : "Crea el primer comunicado de Escuela Digital."
            )
        );

        const button = createElement(
            "button",
            "button-secondary",
            hasRecords ? "Limpiar filtros" : "Crear aviso"
        );

        button.type = "button";
        button.disabled = busy;

        button.addEventListener(
            "click",
            hasRecords
                ? clearFilters
                : () => openNoticeEditor()
        );

        container.append(button);

        $("notices-grid").append(container);
    }


    /* ========================================================
       16. PAGINACIÓN Y RENDERIZADO
       ======================================================== */

    function updatePaginationControls() {
        const total = getFilteredNotices().length;

        const totalPages = Math.max(
            1,
            Math.ceil(total / PAGE_SIZE)
        );

        $("previous-page-button").disabled =
            busy || currentPage <= 1;

        $("next-page-button").disabled =
            busy || currentPage >= totalPages;
    }

    function renderNotices() {
        const filtered = getFilteredNotices();

        const totalPages = Math.max(
            1,
            Math.ceil(filtered.length / PAGE_SIZE)
        );

        currentPage = Math.max(
            1,
            Math.min(currentPage, totalPages)
        );

        const start = (currentPage - 1) * PAGE_SIZE;
        const end = start + PAGE_SIZE;

        const visibleNotices = filtered.slice(start, end);

        const grid = $("notices-grid");

        grid.replaceChildren();

        if (!filtered.length) {
            renderEmptyState(notices.length > 0);

            setText(
                "notices-results",
                `0 de ${notices.length} avisos`
            );

            $("notice-pagination").hidden = true;

            return;
        }

        const fragment = document.createDocumentFragment();

        visibleNotices.forEach(notice => {
            fragment.append(createNoticeCard(notice));
        });

        grid.append(fragment);

        setText(
            "notices-results",
            `Mostrando ${start + 1}–` +
            `${Math.min(end, filtered.length)} de ` +
            `${filtered.length} avisos`
        );

        setText(
            "pagination-information",
            `Página ${currentPage} de ${totalPages}`
        );

        $("notice-pagination").hidden = totalPages <= 1;

        updatePaginationControls();
    }


    /* ========================================================
       17. CONTROL DE VENTANAS MODALES
       ======================================================== */

    function openDialog(id) {
        if (leaving) {
            return;
        }

        const dialog = $(id);

        if (!dialog.open) {
            dialog.showModal();
            dialog.scrollTop = 0;
        }
    }

    function closeDialog(id) {
        if (busy) {
            return;
        }

        const dialog = $(id);

        if (dialog.open) {
            dialog.close();
        }
    }

    function resetEditor() {
        editingNoticeId = null;
        editingSnapshot = null;

        $("notice-form").reset();

        $("notice-id").value = "";

        $("audience-all").checked = true;

        document.querySelectorAll(".audience-role")
            .forEach(input => {
                input.checked = false;
            });

        $("notice-expiration").removeAttribute("min");

        showFormMessage("notice-form-message");
        showFormMessage("audience-message");

        syncAudienceControls();
        updateCharacterCounters();
        updatePublicationInformation();
    }


    /* ========================================================
       18. EDITOR DE AVISOS
       ======================================================== */

    async function openNoticeEditor(id = null) {
        if (busy || leaving || sessionChecking) {
            return;
        }

        setBusy(true);

        try {
            await requireCoordinator();

            resetEditor();

            if (id !== null) {
                const record = await DB.avisos.getById(id);

                if (!record) {
                    throw new Error(
                        "El aviso ya no existe."
                    );
                }

                const notice = normalizeNotice(record);

                editingNoticeId = notice.id;
                editingSnapshot = JSON.stringify(record);

                $("notice-id").value = notice.id;
                $("notice-title").value = notice.titulo;
                $("notice-content").value = notice.contenido;
                $("notice-category").value = notice.categoria;
                $("notice-priority").value = notice.prioridad;
                $("notice-status").value = notice.estado;
                $("notice-pinned").checked = notice.destacado;

                const expiration = String(
                    notice.fechaVencimiento || ""
                );

                $("notice-expiration").value =
                    /^\d{4}-\d{2}-\d{2}$/.test(expiration)
                        ? expiration
                        : "";

                $("audience-all").checked =
                    notice.destinatarios.includes("Todos");

                document.querySelectorAll(".audience-role")
                    .forEach(input => {
                        input.checked =
                            notice.destinatarios.includes(
                                input.value
                            );
                    });

                setText(
                    "notice-editor-title",
                    "Editar aviso"
                );

                setText(
                    "save-notice-button",
                    "Guardar cambios"
                );

            } else {
                setText(
                    "notice-editor-title",
                    "Nuevo aviso"
                );

                setText(
                    "save-notice-button",
                    "Guardar aviso"
                );
            }

            renderCurrentUser();

            updateCharacterCounters();
            updatePublicationInformation();

            openDialog("notice-editor-dialog");

        } catch (error) {
            if (!leaving) {
                showToast(
                    getErrorMessage(error),
                    "error"
                );
            }

        } finally {
            setBusy(false);
        }
    }


    /* ========================================================
       19. CONTADORES DE CARACTERES
       ======================================================== */

    function updateCharacterCounters() {
        const fields = [
            {
                input: "notice-title",
                counter: "title-counter",
                max: 150
            },
            {
                input: "notice-content",
                counter: "content-counter",
                max: 10000
            }
        ];

        fields.forEach(field => {
            const length = $(field.input).value.length;
            const counter = $(field.counter);

            counter.textContent =
                `${length} / ${field.max} caracteres`;

            counter.className = "character-counter";

            if (length > field.max) {
                counter.classList.add("error");

            } else if (length >= field.max * 0.9) {
                counter.classList.add("warning");
            }
        });
    }


    /* ========================================================
       20. DESTINATARIOS
       ======================================================== */

    function syncAudienceControls() {
        const all = $("audience-all").checked;

        document.querySelectorAll(".audience-role")
            .forEach(input => {
                input.disabled = all || busy;

                if (all) {
                    input.checked = false;
                }
            });
    }

    function getSelectedAudience() {
        if ($("audience-all").checked) {
            return ["Todos"];
        }

        return Array.from(
            document.querySelectorAll(
                ".audience-role:checked"
            )
        )
            .map(input => input.value)
            .filter(role => ROLES.includes(role));
    }


    /* ========================================================
       21. CONFIGURACIÓN DE PUBLICACIÓN
       ======================================================== */

    function updatePublicationInformation() {
        const status = $("notice-status").value;
        const expiration = $("notice-expiration").value;

        const information = $("publication-information");

        information.className =
            "notice-publication-information";

        if (status === "publicado") {
            if (expiration && expiration < localToday()) {
                information.classList.add("error");

                information.textContent =
                    "La fecha de vencimiento ya pasó. " +
                    "Selecciona una fecha vigente antes de publicar.";

            } else {
                information.classList.add("publicado");

                information.textContent =
                    "El aviso quedará publicado para los " +
                    "destinatarios seleccionados en el entorno local.";
            }

        } else if (status === "archivado") {
            information.classList.add("archivado");

            information.textContent =
                "El aviso quedará archivado y no aparecerá " +
                "entre los comunicados vigentes.";

        } else {
            information.classList.add("borrador");

            information.textContent =
                "El aviso se guardará como borrador " +
                "hasta que decidas publicarlo.";
        }
    }


    /* ========================================================
       22. VALIDACIÓN DE FORMULARIO
       ======================================================== */

    function validateNoticeData(data) {
        if (
            data.titulo.length < 5 ||
            data.titulo.length > 150
        ) {
            throw new Error(
                "El título debe contener entre 5 y 150 caracteres."
            );
        }

        if (
            data.contenido.length < 10 ||
            data.contenido.length > 10000
        ) {
            throw new Error(
                "El contenido debe contener entre 10 y 10000 caracteres."
            );
        }

        if (!CATEGORIES.includes(data.categoria)) {
            throw new Error(
                "Selecciona una categoría válida."
            );
        }

        if (!Object.hasOwn(PRIORITIES, data.prioridad)) {
            throw new Error(
                "Selecciona una prioridad válida."
            );
        }

        if (![
            "borrador",
            "publicado",
            "archivado"
        ].includes(data.estado)) {
            throw new Error(
                "Selecciona un estado de publicación válido."
            );
        }

        if (
            !Array.isArray(data.destinatarios) ||
            !data.destinatarios.length ||
            data.destinatarios.some(
                role => role !== "Todos" && !ROLES.includes(role)
            )
        ) {
            throw new Error(
                "Selecciona al menos un destinatario válido."
            );
        }

        if (data.fechaVencimiento) {
            if (
                !/^\d{4}-\d{2}-\d{2}$/.test(
                    data.fechaVencimiento
                ) ||
                !parseDate(data.fechaVencimiento)
            ) {
                throw new Error(
                    "La fecha de vencimiento no es válida."
                );
            }

            if (
                data.estado === "publicado" &&
                isExpired(data)
            ) {
                throw new Error(
                    "No puedes publicar un aviso vencido."
                );
            }
        }

        return data;
    }

    function readNoticeForm() {
        const data = {
            titulo: $("notice-title").value.trim(),

            contenido: $("notice-content").value.trim(),

            categoria: $("notice-category").value,

            prioridad: $("notice-priority").value,

            estado: $("notice-status").value,

            destinatarios: getSelectedAudience(),

            fechaVencimiento: $("notice-expiration").value,

            destacado: $("notice-pinned").checked
        };

        return validateNoticeData(data);
    }


    /* ========================================================
       23. GUARDAR AVISOS
       ======================================================== */

    async function saveNotice(event) {
        event.preventDefault();

        if (busy || leaving || sessionChecking) {
            return;
        }

        showFormMessage("notice-form-message");
        showFormMessage("audience-message");

        let data;

        try {
            data = readNoticeForm();

        } catch (error) {
            showFormMessage(
                "notice-form-message",
                getErrorMessage(error)
            );

            if (!getSelectedAudience().length) {
                showFormMessage(
                    "audience-message",
                    "Selecciona al menos un perfil."
                );
            }

            return;
        }

        setBusy(true, $("save-notice-button"));

        let saved = false;

        try {
            await requireCoordinator();

            const now = new Date().toISOString();

            let record;
            let action;
            let details;

            if (editingNoticeId !== null) {
                const original = await DB.avisos.getById(
                    editingNoticeId
                );

                if (!original) {
                    throw new Error(
                        "El aviso fue eliminado."
                    );
                }

                if (
                    JSON.stringify(original) !== editingSnapshot
                ) {
                    throw new Error(
                        "El aviso cambió desde que lo abriste. " +
                        "Cierra el editor y vuelve a abrirlo."
                    );
                }

                record = {
                    ...original,
                    ...data,

                    fechaPublicacion:
                        data.estado === "publicado"
                            ? (
                                original.estado === "publicado" &&
                                original.fechaPublicacion
                                    ? original.fechaPublicacion
                                    : now
                            )
                            : original.fechaPublicacion || null,

                    actualizadoEn: now,
                    actualizadoPorId: currentUser.id
                };

                await DB.avisos.update(record);

                saved = true;

                action = "aviso_actualizado";

                details = {
                    anterior: auditNoticeData(
                        normalizeNotice(original)
                    ),

                    nuevo: auditNoticeData(record)
                };

            } else {
                record = {
                    ...data,

                    fecha: now,

                    fechaPublicacion:
                        data.estado === "publicado"
                            ? now
                            : null,

                    autorId: currentUser.id,
                    autorNombre: currentUser.nombre,
                    autorRol: currentUser.rol,

                    actualizadoEn: now,
                    actualizadoPorId: currentUser.id
                };

                const id = await DB.avisos.add(record);

                record.id = id;

                saved = true;

                action = "aviso_creado";
                details = auditNoticeData(record);
            }

            const audited = await registerAudit(
                action,
                record,
                details
            );

            $("notice-editor-dialog").close();

            resetEditor();

            currentPage = 1;

            await finishOperation(
                "Aviso guardado correctamente.",
                audited
            );

        } catch (error) {
            if (!leaving) {
                if (saved) {
                    $("notice-editor-dialog").close();

                    showPageMessage(
                        "El aviso se guardó, pero ocurrió un " +
                        "error posterior. Actualiza el directorio.",
                        "warning"
                    );

                } else {
                    showFormMessage(
                        "notice-form-message",
                        getErrorMessage(error)
                    );
                }
            }

        } finally {
            setBusy(false);

            if (ready && !leaving) {
                renderNotices();
            }
        }
    }


    /* ========================================================
       24. FINALIZACIÓN DE OPERACIONES
       ======================================================== */

    async function finishOperation(message, audited) {
        let refreshed = true;

        try {
            await loadNotices();

        } catch (error) {
            refreshed = false;

            console.error(
                "Error al actualizar el directorio:",
                error
            );
        }

        const warnings = [];

        if (!audited) {
            warnings.push(
                "No se pudo registrar la operación en auditoría."
            );
        }

        if (!refreshed) {
            warnings.push(
                "No se pudo actualizar el directorio. " +
                "Los datos mostrados pueden estar desactualizados."
            );
        }

        if (warnings.length) {
            showPageMessage(
                message + " " + warnings.join(" "),
                "warning"
            );

            showToast(
                "Operación guardada con advertencias.",
                "warning"
            );

        } else {
            showPageMessage();
            showToast(message);
        }
    }


    /* ========================================================
       25. VISTA DETALLADA
       ======================================================== */

    function renderNoticeDetail(notice, preview = false) {
        const status = getEffectiveStatus(notice);

        setText(
            "notice-detail-mode",
            preview
                ? "VISTA PREVIA"
                : "COMUNICADO INSTITUCIONAL"
        );

        setText(
            "notice-detail-title",
            preview ? "Vista previa del aviso" : "Detalles del aviso"
        );

        setText("detail-title", notice.titulo);
        setText("detail-content", notice.contenido);

        setText("detail-author", notice.autorNombre);

        setText(
            "detail-author-avatar",
            getInitials(notice.autorNombre)
        );

        setText(
            "detail-date",
            preview
                ? "Vista previa sin guardar"
                : formatDate(notice.fecha, true)
        );

        const category = $("detail-category");

        category.className =
            `notice-category-badge category-${slug(notice.categoria)}`;

        category.textContent = notice.categoria;

        const priority = $("detail-priority");

        priority.className =
            `notice-priority-badge priority-${notice.prioridad}`;

        priority.textContent = PRIORITIES[notice.prioridad];

        const statusElement = $("detail-status");

        statusElement.className =
            `notice-status-badge status-${status}`;

        statusElement.textContent = STATUS_LABELS[status];

        $("detail-pinned").hidden = !notice.destacado;

        setText(
            "detail-audience",
            getAudienceLabel(notice.destinatarios)
        );

        setText(
            "detail-publication",
            notice.fechaPublicacion
                ? formatDate(notice.fechaPublicacion, true)
                : "Sin publicar"
        );

        setText(
            "detail-expiration",
            notice.fechaVencimiento
                ? formatDate(notice.fechaVencimiento)
                : "Sin vencimiento"
        );

        setText(
            "detail-updated",
            notice.actualizadoEn
                ? formatDate(notice.actualizadoEn, true)
                : "Sin registrar"
        );

        detailNoticeId = preview ? null : notice.id;

        $("edit-detail-notice-button").hidden = preview;

        openDialog("notice-detail-dialog");
    }

    async function openNoticeDetail(id) {
        if (busy || leaving || sessionChecking) {
            return;
        }

        setBusy(true);

        try {
            await requireCoordinator();

            const record = await DB.avisos.getById(id);

            if (!record) {
                throw new Error("El aviso ya no existe.");
            }

            renderNoticeDetail(
                normalizeNotice(record)
            );

        } catch (error) {
            if (!leaving) {
                showToast(
                    getErrorMessage(error),
                    "error"
                );
            }

        } finally {
            setBusy(false);
        }
    }


    /* ========================================================
       26. VISTA PREVIA
       ======================================================== */

    async function previewNotice() {
        if (busy || leaving || sessionChecking) {
            return;
        }

        showFormMessage("notice-form-message");

        if (!$("notice-form").reportValidity()) {
            return;
        }

        setBusy(true);

        try {
            await requireCoordinator();

            const data = readNoticeForm();

            const original = editingNoticeId !== null
                ? await DB.avisos.getById(editingNoticeId)
                : null;

            if (editingNoticeId !== null && !original) {
                throw new Error("El aviso ya no existe.");
            }

            const preview = {
                ...data,

                autorNombre:
                    original?.autorNombre ||
                    currentUser.nombre,

                autorRol:
                    original?.autorRol ||
                    currentUser.rol,

                fecha:
                    original?.fecha ||
                    new Date().toISOString(),

                fechaPublicacion:
                    original?.fechaPublicacion || null,

                actualizadoEn:
                    original?.actualizadoEn || null
            };

            renderNoticeDetail(preview, true);

        } catch (error) {
            if (!leaving) {
                showFormMessage(
                    "notice-form-message",
                    getErrorMessage(error)
                );
            }

        } finally {
            setBusy(false);
        }
    }


    /* ========================================================
       27. CONFIRMACIÓN DE ACCIONES
       ======================================================== */

    function requestNoticeAction(action, id) {
        if (busy || leaving) {
            return;
        }

        const notice = getNoticeById(id);

        if (!notice) {
            showToast("El aviso no está disponible.", "error");
            return;
        }

        const actions = {
            publish: {
                title: "Publicar aviso",
                message: "¿Deseas publicar este comunicado?",
                description:
                    "Quedará vigente para sus destinatarios configurados.",
                button: "Publicar"
            },

            archive: {
                title: "Archivar aviso",
                message: "¿Deseas archivar este comunicado?",
                description:
                    "Dejará de estar vigente, pero conservará su historial.",
                button: "Archivar"
            },

            restore: {
                title: "Restaurar aviso",
                message: "¿Deseas restaurar este comunicado?",
                description:
                    "Se restaurará como borrador para que puedas revisarlo.",
                button: "Restaurar"
            },

            delete: {
                title: "Eliminar aviso",
                message: "¿Deseas eliminar definitivamente este aviso?",
                description:
                    "Esta operación no se puede deshacer.",
                button: "Eliminar"
            },

            "toggle-pin": {
                title: notice.destacado
                    ? "Desfijar aviso"
                    : "Fijar aviso",

                message: notice.destacado
                    ? "¿Deseas retirar este aviso de los destacados?"
                    : "¿Deseas destacar este aviso?",

                description:
                    "Se modificará su posición entre los avisos vigentes.",

                button: notice.destacado
                    ? "Desfijar"
                    : "Fijar"
            }
        };

        const configuration = actions[action];

        if (!configuration) {
            return;
        }

        pendingAction = {
            action,
            id,
            snapshot: JSON.stringify(notice)
        };

        setText(
            "notice-confirm-title",
            configuration.title
        );

        setText(
            "notice-confirm-message",
            configuration.message
        );

        setText(
            "notice-confirm-name",
            notice.titulo
        );

        setText(
            "notice-confirm-description",
            configuration.description
        );

        const button = $("confirm-notice-action-button");

        button.textContent = configuration.button;

        button.className = action === "delete"
            ? "button-danger"
            : "button-primary";

        showFormMessage("notice-confirm-error");

        openDialog("notice-confirm-dialog");
    }


    /* ========================================================
       28. EJECUTAR ACCIONES
       ======================================================== */

    async function executeNoticeAction() {
        if (
            busy ||
            leaving ||
            sessionChecking ||
            !pendingAction
        ) {
            return;
        }

        const operation = { ...pendingAction };

        setBusy(
            true,
            $("confirm-notice-action-button")
        );

        showFormMessage("notice-confirm-error");

        let saved = false;

        try {
            await requireCoordinator();

            const original = await DB.avisos.getById(
                operation.id
            );

            if (!original) {
                throw new Error(
                    "El aviso ya no existe."
                );
            }

            const notice = normalizeNotice(original);

            if (
                JSON.stringify(notice) !== operation.snapshot
            ) {
                throw new Error(
                    "El aviso cambió. Cancela la operación " +
                    "y actualiza el directorio."
                );
            }

            const now = new Date().toISOString();

            const status = getEffectiveStatus(notice);

            let updated = {
                ...original,

                actualizadoEn: now,
                actualizadoPorId: currentUser.id
            };

            let action;
            let message;

            switch (operation.action) {

                case "publish":

                    if (status !== "borrador") {
                        throw new Error(
                            "Solo puedes publicar borradores."
                        );
                    }

                    validateNoticeData({
                        ...notice,
                        estado: "publicado"
                    });

                    updated.estado = "publicado";
                    updated.fechaPublicacion = now;

                    action = "aviso_publicado";
                    message = "Aviso publicado correctamente.";

                    break;


                case "archive":

                    if (status === "archivado") {
                        throw new Error(
                            "El aviso ya está archivado."
                        );
                    }

                    updated.estado = "archivado";
                    updated.destacado = false;

                    action = "aviso_archivado";
                    message = "Aviso archivado correctamente.";

                    break;


                case "restore":

                    if (status !== "archivado") {
                        throw new Error(
                            "Solo puedes restaurar avisos archivados."
                        );
                    }

                    updated.estado = "borrador";
                    updated.destacado = false;

                    action = "aviso_restaurado";
                    message = "Aviso restaurado como borrador.";

                    break;


                case "toggle-pin":

                    if (status !== "publicado") {
                        throw new Error(
                            "Solo puedes destacar avisos vigentes."
                        );
                    }

                    updated.destacado = !notice.destacado;

                    action = updated.destacado
                        ? "aviso_destacado"
                        : "aviso_desfijado";

                    message = updated.destacado
                        ? "Aviso destacado correctamente."
                        : "Aviso retirado de los destacados.";

                    break;


                case "delete":

                    action = "aviso_eliminado";
                    message = "Aviso eliminado correctamente.";

                    break;


                default:

                    throw new Error(
                        "Operación no reconocida."
                    );
            }

            if (operation.action === "delete") {
                await DB.avisos.delete(notice.id);

            } else {
                await DB.avisos.update(updated);
            }

            saved = true;

            const audited = await registerAudit(
                action,
                notice,
                {
                    anterior: auditNoticeData(notice),

                    nuevo:
                        operation.action === "delete"
                            ? null
                            : auditNoticeData(
                                normalizeNotice(updated)
                            )
                }
            );

            $("notice-confirm-dialog").close();

            pendingAction = null;

            await finishOperation(message, audited);

        } catch (error) {
            if (!leaving) {
                if (saved) {
                    $("notice-confirm-dialog").close();

                    pendingAction = null;

                    showPageMessage(
                        "La operación se guardó, pero no pudo " +
                        "completarse la actualización del módulo.",
                        "warning"
                    );

                } else {
                    showFormMessage(
                        "notice-confirm-error",
                        getErrorMessage(error)
                    );
                }
            }

        } finally {
            setBusy(false);

            if (ready && !leaving) {
                renderNotices();
            }
        }
    }


    /* ========================================================
       29. MENÚ DE CUENTA
       ======================================================== */

    function toggleAccountMenu(force) {
        const menu = $("account-menu");
        const trigger = $("account-trigger");

        const open = typeof force === "boolean"
            ? force
            : menu.hidden;

        menu.hidden = !open;

        trigger.setAttribute(
            "aria-expanded",
            String(open)
        );
    }


    /* ========================================================
       30. PERFIL PERSONAL
       ======================================================== */

    async function openProfile() {
        if (busy || leaving || sessionChecking) {
            return;
        }

        toggleAccountMenu(false);

        setBusy(true);

        try {
            await requireCoordinator();

            const user = await DB.usuarios.getById(
                currentUser.id
            );

            if (!user) {
                throw new Error(
                    "No se encontró tu cuenta."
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
                user.codigo || "Sin identificador"
            );

            setText(
                "profile-status",
                user.activo === true
                    ? "Cuenta activa"
                    : "Cuenta inactiva"
            );

            setText(
                "profile-created",
                formatDate(user.creadoEn, true)
            );

            setText(
                "profile-password-date",
                formatDate(user.passwordUpdatedAt, true)
            );

            openDialog("profile-dialog");

        } catch (error) {
            if (!leaving) {
                showToast(
                    getErrorMessage(error),
                    "error"
                );
            }

        } finally {
            setBusy(false);
        }
    }


    /* ========================================================
       31. VISIBILIDAD DE CONTRASEÑAS
       ======================================================== */

    function resetPasswordVisibility() {
        document.querySelectorAll(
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
        });
    }

    function togglePasswordVisibility(button) {
        const input = $(button.dataset.passwordTarget);

        if (!input) {
            return;
        }

        const visible = input.type === "password";

        input.type = visible ? "text" : "password";

        button.textContent = visible
            ? "Ocultar"
            : "Mostrar";

        button.setAttribute(
            "aria-pressed",
            String(visible)
        );
    }


    /* ========================================================
       32. CAMBIAR CONTRASEÑA
       ======================================================== */

    function openChangePassword() {
        if (busy || leaving) {
            return;
        }

        toggleAccountMenu(false);

        $("change-password-form").reset();

        resetPasswordVisibility();

        showFormMessage("change-password-message");

        openDialog("change-password-dialog");
    }

    async function changePassword(event) {
        event.preventDefault();

        if (busy || leaving || sessionChecking) {
            return;
        }

        const currentPassword =
            $("current-password").value;

        const newPassword =
            $("new-password").value;

        const confirmation =
            $("confirm-new-password").value;

        showFormMessage("change-password-message");

        try {
            AUTH.validatePassword(newPassword);

            if (newPassword !== confirmation) {
                throw new Error(
                    "Las contraseñas nuevas no coinciden."
                );
            }

            if (currentPassword === newPassword) {
                throw new Error(
                    "La nueva contraseña debe ser diferente."
                );
            }

        } catch (error) {
            showFormMessage(
                "change-password-message",
                getErrorMessage(error)
            );

            return;
        }

        setBusy(
            true,
            $("save-change-password-button")
        );

        try {
            await requireCoordinator();

            const result = await AUTH.changePassword(
                currentPassword,
                newPassword
            );

            if (result.auditoriaRegistrada === false) {
                window.alert(
                    "La contraseña se modificó, pero no fue " +
                    "posible registrar el cambio en auditoría."
                );
            }

            returnToLogin();

        } catch (error) {
            if (!leaving) {
                showFormMessage(
                    "change-password-message",
                    getErrorMessage(error)
                );
            }

        } finally {
            setBusy(false);
        }
    }


    /* ========================================================
       33. CERRAR SESIÓN
       ======================================================== */

    function requestLogout() {
        if (busy || leaving) {
            return;
        }

        toggleAccountMenu(false);

        openDialog("logout-dialog");
    }

    async function logout() {
        if (busy || leaving) {
            return;
        }

        setBusy(
            true,
            $("confirm-logout-button")
        );

        try {
            await AUTH.logout();

        } catch (error) {
            console.error(
                "Error durante el cierre de sesión:",
                error
            );

        } finally {
            returnToLogin();
        }
    }


    /* ========================================================
       34. MENÚ LATERAL RESPONSIVO
       ======================================================== */

    function toggleSidebar(force) {
        const sidebar = $("sidebar");
        const button = $("menu-toggle");

        const open = typeof force === "boolean"
            ? force
            : !sidebar.classList.contains("open");

        sidebar.classList.toggle("open", open);

        button.setAttribute(
            "aria-expanded",
            String(open)
        );
    }


    /* ========================================================
       35. RUTAS DEFINITIVAS DE LOS MÓDULOS
       ======================================================== */

    function configureModuleNavigation() {
        const routes = {
            "Calendario institucional": "calendario.html",
            "Reportes": "reportes.html",
            "Reportes institucionales": "reportes.html",
            "Auditoría": "auditoria.html",
            "Configuración": "configuracion.html"
        };

        document.querySelectorAll(
            ".sidebar-nav a[data-module]"
        ).forEach(link => {
            const moduleName = link.dataset.module;
            const route = routes[moduleName];

            if (route) {
                link.setAttribute("href", route);
            }
        });

        document.querySelectorAll(".disabled-link")
            .forEach(link => {
                link.addEventListener("click", event => {
                    event.preventDefault();

                    const name =
                        link.dataset.module ||
                        link.textContent.trim();

                    showToast(
                        `${name} todavía está en desarrollo.`,
                        "warning"
                    );
                });
            });
    }


    /* ========================================================
       36. EVENTOS DEL MÓDULO
       ======================================================== */

    function setupEvents() {

        /* Creación y actualización */

        $("new-notice-button").addEventListener(
            "click",
            () => openNoticeEditor()
        );

        $("refresh-notices-button").addEventListener(
            "click",
            refreshNotices
        );

        $("notice-form").addEventListener(
            "submit",
            saveNotice
        );

        $("preview-notice-button").addEventListener(
            "click",
            previewNotice
        );

        $("confirm-notice-action-button").addEventListener(
            "click",
            executeNoticeAction
        );


        /* Filtros */

        $("notice-search").addEventListener(
            "input",
            () => {
                currentPage = 1;
                renderNotices();
            }
        );

        [
            "category-filter",
            "status-filter",
            "priority-filter",
            "audience-filter",
            "notice-sort"
        ].forEach(id => {
            $(id).addEventListener("change", () => {
                currentPage = 1;
                renderNotices();
            });
        });

        $("clear-filters-button").addEventListener(
            "click",
            clearFilters
        );


        /* Paginación */

        $("previous-page-button").addEventListener(
            "click",
            () => {
                if (busy || currentPage <= 1) {
                    return;
                }

                currentPage--;
                renderNotices();
            }
        );

        $("next-page-button").addEventListener(
            "click",
            () => {
                if (busy) {
                    return;
                }

                const totalPages = Math.ceil(
                    getFilteredNotices().length / PAGE_SIZE
                );

                if (currentPage < totalPages) {
                    currentPage++;
                    renderNotices();
                }
            }
        );


        /* Contadores */

        $("notice-title").addEventListener(
            "input",
            updateCharacterCounters
        );

        $("notice-content").addEventListener(
            "input",
            updateCharacterCounters
        );


        /* Destinatarios */

        $("audience-all").addEventListener(
            "change",
            () => {
                syncAudienceControls();
                showFormMessage("audience-message");
            }
        );

        document.querySelectorAll(".audience-role")
            .forEach(input => {
                input.addEventListener("change", () => {
                    showFormMessage("audience-message");
                });
            });


        /* Publicación */

        $("notice-status").addEventListener(
            "change",
            updatePublicationInformation
        );

        $("notice-expiration").addEventListener(
            "change",
            updatePublicationInformation
        );


        /* Editar desde los detalles */

        $("edit-detail-notice-button").addEventListener(
            "click",
            () => {
                const id = detailNoticeId;

                closeDialog("notice-detail-dialog");

                if (id !== null) {
                    openNoticeEditor(id);
                }
            }
        );


        /* Cierre de ventanas */

        document.querySelectorAll("[data-close-dialog]")
            .forEach(button => {
                button.addEventListener("click", () => {
                    closeDialog(
                        button.dataset.closeDialog
                    );
                });
            });

        document.querySelectorAll(".module-dialog")
            .forEach(dialog => {
                dialog.addEventListener("cancel", event => {
                    if (busy) {
                        event.preventDefault();
                    }
                });
            });

        $("notice-editor-dialog").addEventListener(
            "close",
            resetEditor
        );

        $("notice-detail-dialog").addEventListener(
            "close",
            () => {
                detailNoticeId = null;

                setText("detail-title", "");
                setText("detail-content", "");
            }
        );

        $("notice-confirm-dialog").addEventListener(
            "close",
            () => {
                pendingAction = null;
                showFormMessage("notice-confirm-error");
            }
        );

        $("change-password-dialog").addEventListener(
            "close",
            () => {
                $("change-password-form").reset();

                resetPasswordVisibility();

                showFormMessage("change-password-message");
            }
        );


        /* Menú de cuenta */

        $("account-trigger").addEventListener(
            "click",
            () => toggleAccountMenu()
        );

        $("my-profile-button").addEventListener(
            "click",
            openProfile
        );

        $("change-password-button").addEventListener(
            "click",
            openChangePassword
        );

        $("change-password-form").addEventListener(
            "submit",
            changePassword
        );

        document.querySelectorAll("[data-password-target]")
            .forEach(button => {
                button.addEventListener("click", () => {
                    togglePasswordVisibility(button);
                });
            });


        /* Cerrar sesión */

        $("logout-button").addEventListener(
            "click",
            requestLogout
        );

        $("sidebar-logout-button").addEventListener(
            "click",
            requestLogout
        );

        $("confirm-logout-button").addEventListener(
            "click",
            logout
        );


        /* Navegación móvil */

        $("menu-toggle").addEventListener(
            "click",
            () => toggleSidebar()
        );

        document.addEventListener("click", event => {
            const target = event.target;

            if (!(target instanceof Element)) {
                return;
            }

            if (!target.closest(".account-container")) {
                toggleAccountMenu(false);
            }

            if (
                window.innerWidth <= 720 &&
                !target.closest("#sidebar") &&
                !target.closest("#menu-toggle")
            ) {
                toggleSidebar(false);
            }
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                toggleAccountMenu(false);
                toggleSidebar(false);
            }
        });


        /* Rutas de navegación */

        configureModuleNavigation();

        document.querySelectorAll("#protected-app a")
            .forEach(link => {
                link.addEventListener("click", event => {
                    if (busy) {
                        event.preventDefault();
                    }
                });
            });


        /* Verificación periódica de sesión */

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
                window.location.reload();
            }
        });
    }


    /* ========================================================
       37. INICIALIZACIÓN
       ======================================================== */

    async function initialize() {
        try {
            if (!DB || !AUTH) {
                throw new Error(
                    "No se pudieron cargar las dependencias del sistema."
                );
            }

            setText(
                "current-year",
                new Date().getFullYear()
            );

            setText(
                "session-loading-message",
                "Conectando con la base de datos..."
            );

            await DB.open();

            setText(
                "session-loading-message",
                "Verificando sesión institucional..."
            );

            await requireCoordinator();

            setupEvents();

            renderCurrentUser();

            setText(
                "session-loading-message",
                "Consultando avisos institucionales..."
            );

            await loadNotices();

            ready = true;

            $("session-loading").hidden = true;
            $("protected-app").hidden = false;

            sessionTimer = setInterval(
                checkSession,
                SESSION_CHECK_INTERVAL
            );

        } catch (error) {
            console.error(
                "Error al iniciar el módulo de avisos:",
                error
            );

            if (!leaving) {
                showSessionError(
                    "No fue posible iniciar el módulo. " +
                    getErrorMessage(error)
                );
            }
        }
    }


    /* ========================================================
       38. INICIO DEL SISTEMA
       ======================================================== */

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initialize,
            { once: true }
        );

    } else {
        initialize();
    }

})();

/* ============================================================
   FIN DEL ARCHIVO avisos.js
   ============================================================ */
