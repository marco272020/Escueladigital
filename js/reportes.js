
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: reportes.js
   MÓDULO: REPORTES INSTITUCIONALES

   Calcula estadísticas a partir de usuarios, avisos,
   eventos y auditoría, y permite exportarlas en CSV.
   ============================================================ */

(function () {

    "use strict";

    const $ = (id) => document.getElementById(id);

    const ROLES = [
        { role: "Coordinador", label: "Coordinación", color: "color-coordinador" },
        { role: "Vinculación", label: "Vinculación", color: "color-vinculacion" },
        { role: "Administración", label: "Administración", color: "color-administracion" },
        { role: "Docente", label: "Docentes", color: "color-docente" },
        { role: "Alumno", label: "Alumnos", color: "color-alumno" }
    ];

    const ACTION_LABELS = {
        inicio_sesion: "Inicios de sesión",
        cierre_sesion: "Cierres de sesión",
        acceso_rechazado: "Accesos rechazados",
        configuracion_coordinador_inicial: "Configuración inicial",
        usuario_creado: "Usuarios creados",
        usuario_actualizado: "Usuarios actualizados",
        usuario_activado: "Cuentas activadas",
        usuario_desactivado: "Cuentas desactivadas",
        usuario_eliminado: "Usuarios eliminados",
        contrasena_asignada: "Credenciales asignadas",
        contrasena_modificada: "Contraseñas modificadas",
        contrasena_restablecida: "Contraseñas restablecidas",
        aviso_creado: "Avisos creados",
        aviso_actualizado: "Avisos actualizados",
        aviso_eliminado: "Avisos eliminados",
        evento_creado: "Eventos creados",
        evento_actualizado: "Eventos actualizados",
        evento_eliminado: "Eventos eliminados",
        configuracion_actualizada: "Configuración actualizada",
        respaldo_descargado: "Respaldos descargados",
        reporte_exportado: "Reportes exportados"
    };

    let ctx = null;
    let U = null;

    let data = { users: [], notices: [], events: [], audit: [] };


    /* ========================================================
       1. AUXILIARES DE CLASIFICACIÓN
       ======================================================== */

    function noticeStatus(notice) {

        const status = notice.estado;

        if (status === "archivado") {
            return "Archivado";
        }

        if (status !== "publicado") {
            return "Borrador";
        }

        const expiration = String(notice.fechaVencimiento || "");

        if (expiration) {

            const expired = /^\d{4}-\d{2}-\d{2}$/.test(expiration)
                ? expiration < U.toLocalDateKey(new Date())
                : (U.parseDate(expiration)?.getTime() || 0) < Date.now();

            if (expired) {
                return "Vencido";
            }

        }

        return "Publicado";

    }


    function isCancelled(event) {

        const status = U.normalizeText(event.estado);

        return event.cancelado === true ||
            event.activo === false ||
            status === "cancelado" ||
            status === "cancelada";

    }


    function eventDateKey(event) {

        return String(event.fechaInicio || "").slice(0, 10);

    }


    function countBy(records, getKey) {

        const map = new Map();

        records.forEach((record) => {
            const key = getKey(record);
            map.set(key, (map.get(key) || 0) + 1);
        });

        return map;

    }


    /* ========================================================
       2. GRÁFICA DE BARRAS HORIZONTALES
       ======================================================== */

    function renderBars(containerId, items, emptyText) {

        const container = $(containerId);

        const total = items.reduce((sum, item) => sum + item.value, 0);

        const max = Math.max(...items.map((item) => item.value), 0);

        if (!total) {
            container.replaceChildren(
                U.createEmptyState("Sin datos", emptyText, "▥")
            );
            return;
        }

        const fragment = document.createDocumentFragment();

        items.forEach((item) => {

            const percent = total ? (item.value / total) * 100 : 0;

            const width = max ? (item.value / max) * 100 : 0;

            const row = U.createElement("div", "distribution-item");

            const header = U.createElement("div", "distribution-header");

            const name = U.createElement("div", "distribution-name");

            name.append(
                U.createElement("span", `distribution-dot ${item.color || "color-coordinador"}`),
                document.createTextNode(item.label)
            );

            const values = U.createElement("div", "distribution-values");

            values.append(
                U.createElement("strong", "", U.formatNumber(item.value)),
                U.createElement(
                    "small",
                    "",
                    new Intl.NumberFormat("es-MX", {
                        maximumFractionDigits: 1
                    }).format(percent) + "%"
                )
            );

            header.append(name, values);

            const track = U.createElement("div", "distribution-track");

            track.setAttribute("role", "progressbar");
            track.setAttribute("aria-label", item.label);
            track.setAttribute("aria-valuemin", "0");
            track.setAttribute("aria-valuemax", "100");
            track.setAttribute("aria-valuenow", percent.toFixed(1));

            const fill = U.createElement(
                "div",
                `distribution-fill ${item.color || "color-coordinador"}`
            );

            fill.style.width = `${width}%`;

            track.appendChild(fill);
            row.append(header, track);
            fragment.appendChild(row);

        });

        container.replaceChildren(fragment);

    }


    /* ========================================================
       3. CÁLCULO Y PRESENTACIÓN
       ======================================================== */

    function render() {

        const { users, notices, events, audit } = data;

        const todayKey = U.toLocalDateKey(new Date());

        const statuses = notices.map(noticeStatus);

        const upcoming = events.filter((event) => {
            return !isCancelled(event) && eventDateKey(event) >= todayKey;
        });

        // Indicadores.

        U.setText($("kpi-users"), U.formatNumber(users.length));

        U.setText(
            $("kpi-active"),
            U.formatNumber(users.filter((user) => user.activo === true).length)
        );

        U.setText(
            $("kpi-published"),
            U.formatNumber(statuses.filter((s) => s === "Publicado").length)
        );

        U.setText($("kpi-events"), U.formatNumber(upcoming.length));

        // Usuarios por perfil.

        renderBars(
            "report-roles",
            ROLES.map((item) => ({
                label: item.label,
                color: item.color,
                value: users.filter((user) => user.rol === item.role).length
            })),
            "Registra usuarios desde el módulo Usuarios."
        );

        // Estado de las cuentas.

        const active = users.filter((user) => user.activo === true).length;

        const withCredentials = users.filter(
            (user) => user.passwordHash && user.passwordSalt
        ).length;

        renderBars(
            "report-accounts",
            [
                { label: "Activas", value: active, color: "color-docente" },
                { label: "Inactivas", value: users.length - active, color: "color-administracion" },
                { label: "Con credenciales", value: withCredentials, color: "color-alumno" },
                { label: "Credenciales pendientes", value: users.length - withCredentials, color: "color-vinculacion" }
            ],
            "Aún no hay cuentas registradas."
        );

        // Avisos por estado.

        const statusCount = countBy(statuses, (status) => status);

        renderBars(
            "report-notice-status",
            [
                { label: "Publicados", value: statusCount.get("Publicado") || 0, color: "color-docente" },
                { label: "Borradores", value: statusCount.get("Borrador") || 0, color: "color-coordinador" },
                { label: "Vencidos", value: statusCount.get("Vencido") || 0, color: "color-administracion" },
                { label: "Archivados", value: statusCount.get("Archivado") || 0, color: "color-vinculacion" }
            ],
            "Publica avisos desde el módulo Avisos."
        );

        // Avisos por categoría.

        const colors = [
            "color-alumno",
            "color-docente",
            "color-vinculacion",
            "color-administracion",
            "color-coordinador"
        ];

        renderBars(
            "report-notice-category",
            [...countBy(notices, (notice) => notice.categoria || "General")]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 8)
                .map(([label, value], index) => ({
                    label,
                    value,
                    color: colors[index % colors.length]
                })),
            "Aún no hay avisos registrados."
        );

        // Eventos por mes (próximos seis meses).

        const now = new Date();

        const months = [];

        for (let i = 0; i < 6; i++) {

            const date = new Date(now.getFullYear(), now.getMonth() + i, 1);

            const prefix = U.toLocalDateKey(date).slice(0, 7);

            const label = new Intl.DateTimeFormat("es-MX", {
                month: "long",
                year: "numeric"
            }).format(date);

            months.push({
                label: label.charAt(0).toUpperCase() + label.slice(1),
                color: "color-docente",
                value: events.filter((event) => {
                    return !isCancelled(event) &&
                        eventDateKey(event).startsWith(prefix);
                }).length
            });

        }

        renderBars(
            "report-events-month",
            months,
            "Programa eventos desde el módulo Calendario."
        );

        // Actividad de los últimos 30 días.

        const limit = Date.now() - 30 * 24 * 60 * 60 * 1000;

        const recent = audit.filter((entry) => {
            return (U.parseDate(entry.fecha)?.getTime() || 0) >= limit;
        });

        renderBars(
            "report-activity",
            [...countBy(recent, (entry) => entry.accion || "otra")]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 8)
                .map(([action, value], index) => ({
                    label: ACTION_LABELS[action] ||
                        String(action).replace(/_/g, " "),
                    value,
                    color: colors[index % colors.length]
                })),
            "No hay actividad registrada en los últimos 30 días."
        );

        U.setText($("report-generated-at"), U.formatDateTime(new Date()));

    }


    /* ========================================================
       4. EXPORTACIÓN A CSV
       ======================================================== */

    function exportReport(type) {

        const stamp = U.toLocalDateKey(new Date());

        if (type === "usuarios") {

            U.downloadCsv(
                `usuarios-${stamp}.csv`,
                ["ID", "Nombre", "Correo", "Identificador", "Perfil", "Estado", "Credenciales", "Fecha de registro"],
                data.users.map((user) => [
                    user.id,
                    user.nombre,
                    user.correo,
                    user.codigo || "",
                    user.rol,
                    user.activo === true ? "Activo" : "Inactivo",
                    user.passwordHash ? "Configuradas" : "Pendientes",
                    user.creadoEn || ""
                ])
            );

        } else if (type === "avisos") {

            U.downloadCsv(
                `avisos-${stamp}.csv`,
                ["ID", "Título", "Categoría", "Prioridad", "Estado", "Destinatarios", "Autor", "Publicación", "Vencimiento"],
                data.notices.map((notice) => [
                    notice.id,
                    notice.titulo,
                    notice.categoria || "General",
                    notice.prioridad || "normal",
                    noticeStatus(notice),
                    (notice.destinatarios || []).join(" / "),
                    notice.autorNombre || "",
                    notice.fechaPublicacion || notice.fecha || "",
                    notice.fechaVencimiento || ""
                ])
            );

        } else if (type === "eventos") {

            U.downloadCsv(
                `eventos-${stamp}.csv`,
                ["ID", "Título", "Inicio", "Término", "Lugar", "Categoría", "Estado", "Destinatarios"],
                data.events.map((event) => [
                    event.id,
                    event.titulo || event.nombre || "",
                    event.fechaInicio || "",
                    event.fechaFin || "",
                    event.ubicacion || event.lugar || "",
                    event.categoria || "",
                    isCancelled(event) ? "Cancelado" : "Programado",
                    (event.destinatarios || ["Todos"]).join(" / ")
                ])
            );

        } else {

            return;

        }

        ctx.audit("reporte_exportado", { reporte: type });

        ctx.toast("Reporte descargado.", "success");

    }


    /* ========================================================
       5. REGISTRO DEL MÓDULO
       ======================================================== */

    window.EscuelaModulo.register({

        name: "Reportes",

        init: function (context) {

            ctx = context;
            U = context.utils;

            document.querySelectorAll("[data-export]").forEach((button) => {
                button.addEventListener("click", async () => {
                    if (await ctx.verifySession()) {
                        exportReport(button.dataset.export);
                    }
                });
            });

        },

        refresh: async function (context) {

            const [users, notices, events, audit] = await Promise.all([
                context.db.usuarios.getAll(),
                context.db.avisos.getAll(),
                context.db.eventos.getAll(),
                context.db.auditoria.getAll()
            ]);

            data = { users, notices, events, audit };

            render();

        }

    });


})();
