
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: calendario.js
   MÓDULO: CALENDARIO INSTITUCIONAL

   Alta, edición, cancelación y eliminación de eventos.
   Los eventos se guardan en el almacén "eventos" y se
   muestran en el panel de Coordinación y en los portales
   de cada perfil según sus destinatarios.
   ============================================================ */

(function () {

    "use strict";

    const ROLES = [
        "Coordinador",
        "Vinculación",
        "Administración",
        "Docente",
        "Alumno"
    ];

    const AUDIENCE_LABELS = {
        Todos: "Toda la comunidad",
        Coordinador: "Coordinadores",
        Vinculación: "Vinculación",
        Administración: "Administración",
        Docente: "Docentes",
        Alumno: "Alumnos"
    };

    const $ = (id) => document.getElementById(id);

    const state = {
        events: [],
        viewYear: new Date().getFullYear(),
        viewMonth: new Date().getMonth(),
        selectedDay: null,
        editingId: null,
        deletingId: null,
        saving: false
    };

    let ctx = null;
    let U = null;


    /* ========================================================
       1. FECHAS
       ======================================================== */

    // fechaInicio se guarda como "AAAA-MM-DD" o "AAAA-MM-DDTHH:MM".

    function getDateKey(event) {

        return String(event.fechaInicio || "").slice(0, 10);

    }


    function getTime(event) {

        const value = String(event.fechaInicio || "");

        return value.length > 10 ? value.slice(11, 16) : "";

    }


    function isCancelled(event) {

        const status = U.normalizeText(event.estado);

        return (
            event.cancelado === true ||
            event.activo === false ||
            status === "cancelado" ||
            status === "cancelada"
        );

    }


    function isUpcoming(event) {

        return (
            !isCancelled(event) &&
            getDateKey(event) >= U.toLocalDateKey(new Date())
        );

    }


    function sortByDate(events, descending = false) {

        return [...events].sort((a, b) => {

            const difference = String(a.fechaInicio || "")
                .localeCompare(String(b.fechaInicio || ""));

            return descending ? -difference : difference;

        });

    }


    function formatEventDate(event) {

        const date = U.formatDate(getDateKey(event));

        const time = getTime(event);

        let label = time ? `${date}, ${time} h` : date;

        if (event.fechaFin && event.fechaFin !== getDateKey(event)) {
            label += ` al ${U.formatDate(event.fechaFin)}`;
        }

        return label;

    }


    /* ========================================================
       2. INDICADORES
       ======================================================== */

    function renderIndicators() {

        const today = new Date();

        const monthPrefix = U.toLocalDateKey(today).slice(0, 7);

        U.setText(
            $("kpi-upcoming"),
            U.formatNumber(state.events.filter(isUpcoming).length)
        );

        U.setText(
            $("kpi-month"),
            U.formatNumber(
                state.events.filter((event) => {
                    return !isCancelled(event) &&
                        getDateKey(event).startsWith(monthPrefix);
                }).length
            )
        );

        U.setText($("kpi-total"), U.formatNumber(state.events.length));

        U.setText(
            $("kpi-cancelled"),
            U.formatNumber(state.events.filter(isCancelled).length)
        );

    }


    /* ========================================================
       3. VISTA MENSUAL
       ======================================================== */

    function renderCalendar() {

        const grid = $("calendar-grid");

        const first = new Date(state.viewYear, state.viewMonth, 1);

        const title = new Intl.DateTimeFormat("es-MX", {
            month: "long",
            year: "numeric"
        }).format(first);

        U.setText(
            $("calendar-title"),
            title.charAt(0).toUpperCase() + title.slice(1)
        );

        // La semana inicia en lunes.

        const offset = (first.getDay() + 6) % 7;

        const start = new Date(state.viewYear, state.viewMonth, 1 - offset);

        const todayKey = U.toLocalDateKey(new Date());

        const byDay = new Map();

        state.events.forEach((event) => {

            const key = getDateKey(event);

            if (!byDay.has(key)) {
                byDay.set(key, []);
            }

            byDay.get(key).push(event);

        });

        const fragment = document.createDocumentFragment();

        for (let i = 0; i < 42; i++) {

            const date = new Date(
                start.getFullYear(),
                start.getMonth(),
                start.getDate() + i
            );

            const key = U.toLocalDateKey(date);

            const dayEvents = sortByDate(byDay.get(key) || []);

            const cell = U.createElement("button", "calendar-day");

            cell.type = "button";
            cell.dataset.date = key;
            cell.setAttribute("role", "gridcell");

            if (date.getMonth() !== state.viewMonth) {
                cell.classList.add("is-outside");
            }

            if (key === todayKey) {
                cell.classList.add("is-today");
            }

            if (key === state.selectedDay) {
                cell.classList.add("is-selected");
                cell.setAttribute("aria-selected", "true");
            }

            cell.setAttribute(
                "aria-label",
                `${U.formatDate(key)}: ` +
                (dayEvents.length
                    ? `${dayEvents.length} evento(s)`
                    : "sin eventos")
            );

            cell.appendChild(
                U.createElement("span", "calendar-day-number", date.getDate())
            );

            dayEvents.slice(0, 2).forEach((event) => {

                const chip = U.createElement(
                    "span",
                    "calendar-event-chip" +
                    (isCancelled(event) ? " is-cancelled" : ""),
                    event.titulo || "Evento"
                );

                cell.appendChild(chip);

            });

            if (dayEvents.length > 2) {
                cell.appendChild(
                    U.createElement(
                        "span",
                        "calendar-more",
                        `+${dayEvents.length - 2} más`
                    )
                );
            }

            fragment.appendChild(cell);

        }

        grid.replaceChildren(fragment);

    }


    function moveMonth(step) {

        const date = new Date(state.viewYear, state.viewMonth + step, 1);

        state.viewYear = date.getFullYear();
        state.viewMonth = date.getMonth();

        renderCalendar();

    }


    function goToday() {

        const today = new Date();

        state.viewYear = today.getFullYear();
        state.viewMonth = today.getMonth();
        state.selectedDay = null;

        renderAll();

    }


    /* ========================================================
       4. LISTADO DE EVENTOS
       ======================================================== */

    function getFilteredEvents() {

        const search = U.normalizeText($("event-search").value);

        const category = $("event-category-filter").value;

        const status = $("event-status-filter").value;

        const todayKey = U.toLocalDateKey(new Date());

        let events = state.events.filter((event) => {

            if (state.selectedDay) {
                return getDateKey(event) === state.selectedDay;
            }

            if (status === "upcoming") {
                return isUpcoming(event);
            }

            if (status === "past") {
                return !isCancelled(event) && getDateKey(event) < todayKey;
            }

            if (status === "cancelled") {
                return isCancelled(event);
            }

            return true;

        });

        if (category) {
            events = events.filter((event) => event.categoria === category);
        }

        if (search) {
            events = events.filter((event) => {
                return U.normalizeText([
                    event.titulo,
                    event.descripcion,
                    event.ubicacion,
                    event.categoria
                ].join(" ")).includes(search);
            });
        }

        return sortByDate(
            events,
            !state.selectedDay && status === "past"
        );

    }


    function createEventItem(event) {

        const date = U.parseDate(getDateKey(event));

        const item = U.createElement(
            "article",
            "dashboard-event-item module-event-item" +
            (isCancelled(event) ? " is-cancelled" : "")
        );

        const dateBox = U.createElement("div", "event-date-box");

        dateBox.append(
            U.createElement("strong", "", date ? date.getDate() : "—"),
            U.createElement(
                "small",
                "",
                date
                    ? new Intl.DateTimeFormat("es-MX", { month: "short" })
                        .format(date)
                    : "—"
            )
        );

        const information = U.createElement("div", "event-information");

        const titleRow = U.createElement("div", "module-event-title-row");

        titleRow.appendChild(
            U.createElement("strong", "event-title", event.titulo || "Evento")
        );

        if (isCancelled(event)) {
            titleRow.appendChild(
                U.createElement("span", "module-cancelled-badge", "Cancelado")
            );
        }

        information.appendChild(titleRow);

        if (event.descripcion) {
            information.appendChild(
                U.createElement("span", "event-description", event.descripcion)
            );
        }

        information.appendChild(
            U.createElement("span", "event-description", formatEventDate(event))
        );

        if (event.ubicacion) {
            information.appendChild(
                U.createElement(
                    "span",
                    "event-location",
                    `Lugar: ${event.ubicacion}`
                )
            );
        }

        const meta = U.createElement("div", "module-event-meta");

        meta.appendChild(
            U.createElement(
                "span",
                "event-category",
                event.categoria || "Institucional"
            )
        );

        const audience = Array.isArray(event.destinatarios) &&
            event.destinatarios.length
            ? event.destinatarios
            : ["Todos"];

        meta.appendChild(
            U.createElement(
                "span",
                "module-audience",
                audience.map((role) => AUDIENCE_LABELS[role] || role)
                    .join(", ")
            )
        );

        information.appendChild(meta);

        const actions = U.createElement("div", "module-event-actions");

        const edit = U.createElement("button", "action-button action-edit", "Editar");

        edit.type = "button";
        edit.dataset.action = "edit";
        edit.dataset.id = String(event.id);

        const remove = U.createElement(
            "button",
            "action-button action-delete",
            "Eliminar"
        );

        remove.type = "button";
        remove.dataset.action = "delete";
        remove.dataset.id = String(event.id);

        actions.append(edit, remove);

        item.append(dateBox, information, actions);

        return item;

    }


    function renderList() {

        const events = getFilteredEvents();

        const list = $("events-list");

        $("clear-day-button").hidden = !state.selectedDay;

        U.setText(
            $("events-list-title"),
            state.selectedDay
                ? `Eventos del ${U.formatDate(state.selectedDay)}`
                : "Eventos"
        );

        if (!events.length) {

            list.replaceChildren(
                U.createEmptyState(
                    state.events.length
                        ? "Sin eventos para mostrar"
                        : "Aún no hay eventos",
                    state.events.length
                        ? "Cambia los filtros o selecciona otro día."
                        : "Usa el botón «Nuevo evento» para programar el primero.",
                    "□"
                )
            );

        } else {

            const fragment = document.createDocumentFragment();

            events.forEach((event) => {
                fragment.appendChild(createEventItem(event));
            });

            list.replaceChildren(fragment);

        }

        U.setText(
            $("events-results"),
            `${events.length} evento(s) · ${state.events.length} registrados`
        );

    }


    function renderAll() {

        renderIndicators();
        renderCalendar();
        renderList();

    }


    /* ========================================================
       5. FORMULARIO DE EVENTOS
       ======================================================== */

    function setFormMessage(message, type = "error") {

        const element = $("event-form-message");

        element.textContent = message;
        element.className = message ? `form-message ${type}` : "form-message";

    }


    function getAudienceInputs() {

        return [...document.querySelectorAll("input[name='event-audience']")];

    }


    function syncAudience(source) {

        const all = $("event-audience-all");

        const inputs = getAudienceInputs();

        if (source === all && all.checked) {
            inputs.forEach((input) => { input.checked = false; });
        }

        if (source !== all && inputs.some((input) => input.checked)) {
            all.checked = false;
        }

        if (!all.checked && !inputs.some((input) => input.checked)) {
            all.checked = true;
        }

    }


    function openEditor(event = null, presetDate = null) {

        $("event-form").reset();
        setFormMessage("");

        state.editingId = event ? event.id : null;

        U.setText(
            $("event-dialog-title"),
            event ? "Editar evento" : "Nuevo evento"
        );

        getAudienceInputs().forEach((input) => { input.checked = false; });

        $("event-audience-all").checked = true;

        if (event) {

            $("event-title").value = event.titulo || "";
            $("event-description").value = event.descripcion || "";
            $("event-date").value = getDateKey(event);
            $("event-time").value = getTime(event);
            $("event-end-date").value = event.fechaFin || "";
            $("event-location").value = event.ubicacion || "";
            $("event-category").value = event.categoria || "Institucional";
            $("event-status").value = isCancelled(event) ? "cancelado" : "programado";

            const audience = Array.isArray(event.destinatarios)
                ? event.destinatarios
                : [];

            if (audience.length && !audience.includes("Todos")) {

                $("event-audience-all").checked = false;

                getAudienceInputs().forEach((input) => {
                    input.checked = audience.includes(input.value);
                });

            }

        } else {

            $("event-date").value =
                presetDate || state.selectedDay || U.toLocalDateKey(new Date());

            $("event-category").value = "Institucional";

        }

        ctx.openDialog($("event-dialog"));
        $("event-title").focus();

    }


    function readForm() {

        const titulo = $("event-title").value.trim().replace(/\s+/g, " ");

        const fecha = $("event-date").value;

        const hora = $("event-time").value;

        const fechaFin = $("event-end-date").value;

        if (titulo.length < 3) {
            throw new Error("El título debe tener al menos 3 caracteres.");
        }

        if (!U.parseDate(fecha)) {
            throw new Error("Selecciona una fecha de inicio válida.");
        }

        if (hora && !/^\d{2}:\d{2}$/.test(hora)) {
            throw new Error("La hora no es válida.");
        }

        if (fechaFin) {

            if (!U.parseDate(fechaFin)) {
                throw new Error("La fecha de término no es válida.");
            }

            if (fechaFin < fecha) {
                throw new Error(
                    "La fecha de término no puede ser anterior al inicio."
                );
            }

        }

        let destinatarios = ["Todos"];

        if (!$("event-audience-all").checked) {

            destinatarios = getAudienceInputs()
                .filter((input) => input.checked && ROLES.includes(input.value))
                .map((input) => input.value);

            if (!destinatarios.length) {
                throw new Error("Selecciona al menos un destinatario.");
            }

        }

        const estado = $("event-status").value === "cancelado"
            ? "cancelado"
            : "programado";

        return {
            titulo: titulo,
            descripcion: $("event-description").value.trim(),
            fechaInicio: hora ? `${fecha}T${hora}` : fecha,
            fechaFin: fechaFin || "",
            ubicacion: $("event-location").value.trim(),
            categoria: $("event-category").value || "Institucional",
            destinatarios: destinatarios,
            estado: estado,
            cancelado: estado === "cancelado",
            activo: true
        };

    }


    function setSaving(value) {

        state.saving = value;

        const dialog = $("event-dialog");

        dialog.dataset.busy = String(value);

        dialog.querySelectorAll("input, select, textarea, button")
            .forEach((element) => { element.disabled = value; });

        U.setText(
            $("save-event-button"),
            value ? "Guardando..." : "Guardar evento"
        );

    }


    async function handleSave(event) {

        event.preventDefault();

        if (state.saving) {
            return;
        }

        let data;

        try {
            data = readForm();
        } catch (error) {
            setFormMessage(error.message);
            return;
        }

        setSaving(true);

        try {

            if (!(await ctx.verifySession())) {
                return;
            }

            const now = new Date().toISOString();

            const user = ctx.user;

            let action;
            let record;

            if (state.editingId !== null) {

                const original = await ctx.db.eventos.getById(state.editingId);

                if (!original) {
                    throw new Error("El evento ya no existe.");
                }

                record = {
                    ...original,
                    ...data,
                    actualizadoEn: now,
                    actualizadoPor: user.id
                };

                await ctx.db.eventos.update(record);

                action = "evento_actualizado";

            } else {

                record = {
                    ...data,
                    creadoEn: now,
                    actualizadoEn: now,
                    autorId: user.id,
                    autorNombre: user.nombre
                };

                record.id = await ctx.db.eventos.add(record);

                action = "evento_creado";

            }

            await ctx.audit(action, {
                eventoId: record.id,
                titulo: record.titulo,
                fecha: record.fechaInicio
            });

            setSaving(false);
            ctx.closeDialog($("event-dialog"));

            ctx.toast(
                action === "evento_creado"
                    ? "Evento programado correctamente."
                    : "Evento actualizado correctamente.",
                "success"
            );

            // Mostrar el mes del evento guardado.

            const date = U.parseDate(getDateKey(record));

            if (date) {
                state.viewYear = date.getFullYear();
                state.viewMonth = date.getMonth();
            }

            await ctx.refresh({ silent: true });

        } catch (error) {

            console.error("Error al guardar el evento:", error);

            setFormMessage(error.message || "No fue posible guardar el evento.");

        } finally {

            setSaving(false);

        }

    }


    /* ========================================================
       6. ELIMINAR EVENTO
       ======================================================== */

    function openDelete(event) {

        state.deletingId = event.id;

        U.setText($("delete-event-name"), event.titulo || "Evento");

        ctx.openDialog($("delete-event-dialog"));

    }


    async function handleDelete() {

        if (state.deletingId === null || state.saving) {
            return;
        }

        const dialog = $("delete-event-dialog");

        const button = $("confirm-delete-event-button");

        state.saving = true;
        dialog.dataset.busy = "true";
        button.disabled = true;
        button.textContent = "Eliminando...";

        try {

            if (!(await ctx.verifySession())) {
                return;
            }

            const event = await ctx.db.eventos.getById(state.deletingId);

            await ctx.db.eventos.delete(state.deletingId);

            await ctx.audit("evento_eliminado", {
                eventoId: state.deletingId,
                titulo: event ? event.titulo : ""
            });

            ctx.toast("Evento eliminado.", "success");

        } catch (error) {

            console.error(error);
            ctx.toast("No fue posible eliminar el evento.", "error");

        } finally {

            state.saving = false;
            state.deletingId = null;
            dialog.dataset.busy = "false";
            button.disabled = false;
            button.textContent = "Eliminar evento";
            ctx.closeDialog(dialog);

        }

        await ctx.refresh({ silent: true });

    }


    /* ========================================================
       7. EVENTOS DE LA INTERFAZ
       ======================================================== */

    function setupEvents() {

        $("new-event-button").addEventListener("click", () => openEditor());

        $("calendar-prev").addEventListener("click", () => moveMonth(-1));
        $("calendar-next").addEventListener("click", () => moveMonth(1));
        $("calendar-today").addEventListener("click", goToday);

        $("calendar-grid").addEventListener("click", (event) => {

            const cell = event.target.closest("[data-date]");

            if (!cell) {
                return;
            }

            state.selectedDay =
                state.selectedDay === cell.dataset.date
                    ? null
                    : cell.dataset.date;

            renderCalendar();
            renderList();

        });

        $("calendar-grid").addEventListener("dblclick", (event) => {

            const cell = event.target.closest("[data-date]");

            if (cell) {
                openEditor(null, cell.dataset.date);
            }

        });

        $("clear-day-button").addEventListener("click", () => {
            state.selectedDay = null;
            renderCalendar();
            renderList();
        });

        $("event-search").addEventListener("input", renderList);

        ["event-category-filter", "event-status-filter"]
            .forEach((id) => $(id).addEventListener("change", () => {
                state.selectedDay = null;
                renderCalendar();
                renderList();
            }));

        $("events-list").addEventListener("click", (event) => {

            const button = event.target.closest("[data-action]");

            if (!button) {
                return;
            }

            const record = state.events.find(
                (item) => String(item.id) === button.dataset.id
            );

            if (!record) {
                return;
            }

            if (button.dataset.action === "edit") {
                openEditor(record);
            } else {
                openDelete(record);
            }

        });

        $("event-audience-all").addEventListener(
            "change",
            (event) => syncAudience(event.target)
        );

        getAudienceInputs().forEach((input) => {
            input.addEventListener("change", () => syncAudience(input));
        });

        $("event-form").addEventListener("submit", handleSave);

        $("confirm-delete-event-button").addEventListener("click", handleDelete);

    }


    /* ========================================================
       8. REGISTRO DEL MÓDULO
       ======================================================== */

    window.EscuelaModulo.register({

        name: "Calendario",

        init: function (context) {
            ctx = context;
            U = context.utils;
            setupEvents();
        },

        refresh: async function (context) {

            const events = await context.db.eventos.getAll();

            if (!Array.isArray(events)) {
                throw new Error("La base de datos devolvió eventos no válidos.");
            }

            state.events = events;

            renderAll();

        }

    });


})();
