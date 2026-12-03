
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: auditoria.js
   MÓDULO: AUDITORÍA INSTITUCIONAL

   Consulta de solo lectura del almacén "auditoria",
   con filtros, paginación y exportación a CSV.
   ============================================================ */

(function () {

    "use strict";

    const $ = (id) => document.getElementById(id);

    const PAGE_SIZE = 25;

    const ACTIONS = {
        inicio_sesion: "Inicio de sesión",
        cierre_sesion: "Cierre de sesión",
        acceso_rechazado: "Acceso rechazado",
        configuracion_coordinador_inicial: "Configuración inicial",
        usuario_creado: "Usuario creado",
        usuario_actualizado: "Usuario actualizado",
        usuario_activado: "Cuenta activada",
        usuario_desactivado: "Cuenta desactivada",
        usuario_eliminado: "Usuario eliminado",
        contrasena_asignada: "Credenciales asignadas",
        contrasena_modificada: "Contraseña modificada",
        contrasena_restablecida: "Contraseña restablecida",
        aviso_creado: "Aviso creado",
        aviso_actualizado: "Aviso actualizado",
        aviso_eliminado: "Aviso eliminado",
        evento_creado: "Evento creado",
        evento_actualizado: "Evento actualizado",
        evento_eliminado: "Evento eliminado",
        configuracion_actualizada: "Configuración actualizada",
        respaldo_descargado: "Respaldo descargado",
        reporte_exportado: "Reporte exportado",
        auditoria_exportada: "Auditoría exportada"
    };

    const DANGER = ["acceso_rechazado", "usuario_eliminado", "aviso_eliminado", "evento_eliminado"];

    let ctx = null;
    let U = null;

    const state = {
        records: [],
        page: 1
    };


    /* ========================================================
       1. AUXILIARES
       ======================================================== */

    function actionLabel(action) {

        if (Object.prototype.hasOwnProperty.call(ACTIONS, action)) {
            return ACTIONS[action];
        }

        const text = String(action || "Actividad").replace(/_/g, " ");

        return text.charAt(0).toUpperCase() + text.slice(1);

    }


    function detailsText(details) {

        if (!details || typeof details !== "object") {
            return details ? String(details) : "";
        }

        return Object.entries(details)
            .filter(([, value]) => value !== null && value !== undefined && value !== "")
            .map(([key, value]) => {
                const text = typeof value === "object"
                    ? JSON.stringify(value)
                    : String(value);
                return `${key}: ${text}`;
            })
            .join(" · ");

    }


    function fillSelect(select, values, labeler) {

        const current = select.value;

        const options = [new Option(select.id === "audit-action-filter" ? "Todas" : "Todos", "")];

        values.forEach((value) => {
            options.push(new Option(labeler(value), value));
        });

        select.replaceChildren(...options);

        select.value = values.includes(current) ? current : "";

    }


    /* ========================================================
       2. INDICADORES
       ======================================================== */

    function renderIndicators() {

        const records = state.records;

        const todayKey = U.toLocalDateKey(new Date());

        const limit = Date.now() - 30 * 24 * 60 * 60 * 1000;

        U.setText($("kpi-audit-total"), U.formatNumber(records.length));

        U.setText(
            $("kpi-audit-today"),
            U.formatNumber(records.filter((entry) => {
                const date = U.parseDate(entry.fecha);
                return date && U.toLocalDateKey(date) === todayKey;
            }).length)
        );

        U.setText(
            $("kpi-audit-rejected"),
            U.formatNumber(records.filter((entry) => {
                return entry.accion === "acceso_rechazado" &&
                    (U.parseDate(entry.fecha)?.getTime() || 0) >= limit;
            }).length)
        );

        U.setText(
            $("kpi-audit-users"),
            U.formatNumber(new Set(
                records.map((entry) => entry.usuario).filter(Boolean)
            ).size)
        );

    }


    /* ========================================================
       3. FILTROS
       ======================================================== */

    function getFiltered() {

        const search = U.normalizeText($("audit-search").value);

        const action = $("audit-action-filter").value;

        const module = $("audit-module-filter").value;

        const from = $("audit-from").value;

        const to = $("audit-to").value;

        return state.records.filter((entry) => {

            if (action && entry.accion !== action) {
                return false;
            }

            if (module && (entry.modulo || "Sin módulo") !== module) {
                return false;
            }

            const date = U.parseDate(entry.fecha);

            const key = date ? U.toLocalDateKey(date) : "";

            if (from && key < from) {
                return false;
            }

            if (to && key > to) {
                return false;
            }

            if (!search) {
                return true;
            }

            return U.normalizeText([
                entry.usuario,
                entry.rol,
                entry.modulo,
                actionLabel(entry.accion),
                detailsText(entry.detalles)
            ].join(" ")).includes(search);

        });

    }


    /* ========================================================
       4. TABLA Y PAGINACIÓN
       ======================================================== */

    function createRow(entry) {

        const row = document.createElement("tr");

        const date = U.createElement("td", "audit-date", U.formatDateTime(entry.fecha));

        const actionCell = document.createElement("td");

        actionCell.appendChild(
            U.createElement(
                "span",
                "audit-action-badge" +
                (DANGER.includes(entry.accion) ? " is-danger" : ""),
                actionLabel(entry.accion)
            )
        );

        const module = U.createElement("td", "", entry.modulo || "—");

        const user = U.createElement("td", "", entry.usuario || "Desconocido");

        const roleCell = document.createElement("td");

        if (entry.rol) {
            roleCell.appendChild(
                U.createElement("span", `role-badge ${U.getRoleClass(entry.rol)}`, entry.rol)
            );
        } else {
            roleCell.textContent = "—";
        }

        const text = detailsText(entry.detalles);

        const details = U.createElement("td", "audit-details", text || "—");

        details.title = text;

        row.append(date, actionCell, module, user, roleCell, details);

        return row;

    }


    function renderTable() {

        const filtered = getFiltered();

        const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

        state.page = Math.min(Math.max(1, state.page), pages);

        const start = (state.page - 1) * PAGE_SIZE;

        const shown = filtered.slice(start, start + PAGE_SIZE);

        const body = $("audit-table-body");

        if (!shown.length) {

            const row = document.createElement("tr");

            const cell = U.createElement("td", "table-loading");

            cell.colSpan = 6;

            cell.appendChild(
                U.createEmptyState(
                    "Sin registros",
                    state.records.length
                        ? "Ningún registro coincide con los filtros."
                        : "Las operaciones de la plataforma aparecerán aquí.",
                    "≡"
                )
            );

            row.appendChild(cell);
            body.replaceChildren(row);

        } else {

            const fragment = document.createDocumentFragment();

            shown.forEach((entry) => fragment.appendChild(createRow(entry)));

            body.replaceChildren(fragment);

        }

        U.setText(
            $("audit-results"),
            filtered.length
                ? `Mostrando ${start + 1}–${start + shown.length} de ${filtered.length} registros`
                : "0 registros"
        );

        U.setText($("audit-page"), `Página ${state.page} de ${pages}`);

        $("audit-prev").disabled = state.page <= 1;
        $("audit-next").disabled = state.page >= pages;

    }


    /* ========================================================
       5. EXPORTACIÓN
       ======================================================== */

    async function exportAudit() {

        if (!(await ctx.verifySession())) {
            return;
        }

        const filtered = getFiltered();

        if (!filtered.length) {
            ctx.toast("No hay registros para exportar.", "warning");
            return;
        }

        U.downloadCsv(
            `auditoria-${U.toLocalDateKey(new Date())}.csv`,
            ["Fecha", "Acción", "Módulo", "Usuario", "Perfil", "Detalles"],
            filtered.map((entry) => [
                entry.fecha || "",
                actionLabel(entry.accion),
                entry.modulo || "",
                entry.usuario || "",
                entry.rol || "",
                detailsText(entry.detalles)
            ])
        );

        await ctx.audit("auditoria_exportada", { registros: filtered.length });

        ctx.toast("Auditoría exportada.", "success");

        await ctx.refresh({ silent: true });

    }


    /* ========================================================
       6. REGISTRO DEL MÓDULO
       ======================================================== */

    window.EscuelaModulo.register({

        name: "Auditoría",

        init: function (context) {

            ctx = context;
            U = context.utils;

            $("audit-search").addEventListener("input", () => {
                state.page = 1;
                renderTable();
            });

            ["audit-action-filter", "audit-module-filter", "audit-from", "audit-to"]
                .forEach((id) => $(id).addEventListener("change", () => {
                    state.page = 1;
                    renderTable();
                }));

            $("audit-prev").addEventListener("click", () => {
                state.page--;
                renderTable();
            });

            $("audit-next").addEventListener("click", () => {
                state.page++;
                renderTable();
            });

            $("clear-audit-filters").addEventListener("click", () => {
                ["audit-search", "audit-action-filter", "audit-module-filter", "audit-from", "audit-to"]
                    .forEach((id) => { $(id).value = ""; });
                state.page = 1;
                renderTable();
            });

            $("export-audit-button").addEventListener("click", exportAudit);

        },

        refresh: async function (context) {

            const records = await context.db.auditoria.getAll();

            if (!Array.isArray(records)) {
                throw new Error("La base de datos devolvió registros no válidos.");
            }

            state.records = records.sort((a, b) => {
                return String(b.fecha || "").localeCompare(String(a.fecha || "")) ||
                    (Number(b.id) || 0) - (Number(a.id) || 0);
            });

            fillSelect(
                $("audit-action-filter"),
                [...new Set(records.map((entry) => entry.accion).filter(Boolean))]
                    .sort((a, b) => actionLabel(a).localeCompare(actionLabel(b), "es")),
                actionLabel
            );

            fillSelect(
                $("audit-module-filter"),
                [...new Set(records.map((entry) => entry.modulo || "Sin módulo"))]
                    .sort((a, b) => a.localeCompare(b, "es")),
                (value) => value
            );

            renderIndicators();
            renderTable();

        }

    });


})();
