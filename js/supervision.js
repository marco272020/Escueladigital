
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: supervision.js
   MÓDULO: VISTA SUPERVISORA (COORDINACIÓN)

   Dashboard global y consulta de SOLO LECTURA de los
   módulos operativos: horarios, tiendas y ventas, fondos,
   servicio social, tutorías, calificaciones y correos.
   ============================================================ */

(function () {

    "use strict";

    const UI = window.EscuelaUI;
    const DATA = window.EscuelaData;
    const el = UI.el;

    let ctx = null;

    const view = { tab: "horarios", grupoId: null };


    function weekStart() {

        const d = new Date();
        const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
        return start;

    }


    function isThisWeek(key) {

        const start = weekStart();
        const end = new Date(start);
        end.setDate(end.getDate() + 7);
        const date = UI.parseDate(key);
        return Boolean(date) && date >= start && date < end;

    }


    async function load() {

        await DATA.open();

        const names = [
            "perfiles", "materias", "aulas", "grupos", "horarios", "tiendas", "productos",
            "pedidos", "fondos", "presupuestos", "reportesServicio", "tutorias",
            "calificaciones", "notificaciones", "carteras", "actividades", "entregas"
        ];

        const values = await Promise.all(names.map((n) => DATA.getAll(n)));

        const data = {};

        names.forEach((n, i) => { data[n] = values[i]; });

        data.users = await ctx.db.usuarios.getAll();

        const map = (list) => new Map(list.map((x) => [x.id, x]));

        data.user = map(data.users);
        data.materia = map(data.materias);
        data.aula = map(data.aulas);
        data.grupo = map(data.grupos);
        data.perfil = new Map(data.perfiles.map((p) => [p.usuarioId, p]));

        return data;

    }


    const name = (map, id, fallback = "—") => (map.get(Number(id)) || {}).nombre || fallback;


    /* ========================================================
       PESTAÑAS (SOLO LECTURA)
       ======================================================== */

    function tabHorarios(d) {

        return async (h) => {

            if (!d.grupos.length) {
                UI.mount(h, UI.empty("Sin grupos", "Administración aún no registra catálogos.", "○"));
                return;
            }

            if (!d.grupos.some((g) => g.id === view.grupoId)) view.grupoId = d.grupos[0].id;

            const holder = el("div");

            const draw = () => {
                const byBlock = new Map(d.horarios.filter((x) => x.grupoId === view.grupoId).map((x) => [UI.blockKey(x.dia, x.hora), x]));
                UI.fill(holder, 
                    UI.legend([["is-class", "Publicada"], ["is-draft", "Borrador"]]),
                    UI.weekGrid({
                        cell: (dia, hora) => {
                            const x = byBlock.get(UI.blockKey(dia, hora));
                            return x ? {
                                className: x.publicado ? "is-class" : "is-draft",
                                content: [el("strong", { text: name(d.materia, x.materiaId) }), el("small", { text: `${name(d.user, x.docenteId)} · ${name(d.aula, x.aulaId)}` })]
                            } : {};
                        }
                    })
                );
            };

            UI.mount(h, UI.filters([{
                type: "select", label: "Grupo", value: view.grupoId,
                options: d.grupos.map((g) => ({ value: g.id, label: g.nombre })),
                onchange: (v) => { view.grupoId = Number(v); draw(); }
            }]), holder);

            draw();

        };

    }


    function tabTiendas(d) {

        const STATES = { pendiente: ["Pendiente", "orange"], activa: ["Activa", "green"], rechazada: ["Rechazada", "red"], suspendida: ["Suspendida", "gray"] };

        return async (h) => UI.mount(h, 
            UI.table({
                minWidth: 860,
                rows: d.tiendas,
                empty: "Sin tiendas registradas.",
                columns: [
                    { label: "Tienda", render: (t) => el("div", { class: "ui-cell-main" }, [el("strong", { text: t.nombre }), el("small", { text: t.categoria || "" })]) },
                    { label: "Estudiante", render: (t) => name(d.user, t.alumnoId) },
                    { label: "Estado", render: (t) => UI.badge(...(STATES[t.estado] || STATES.pendiente)) },
                    { label: "Productos", render: (t) => d.productos.filter((p) => p.tiendaId === t.id).length },
                    { label: "Ventas", render: (t) => UI.money(d.pedidos.filter((p) => p.tiendaId === t.id && p.estado !== "cancelado").reduce((s, p) => s + p.total, 0)) }
                ]
            }),
            el("h3", { class: "ui-subtitle", text: "Últimos pedidos" }),
            UI.table({
                minWidth: 860,
                rows: [...d.pedidos].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 50),
                empty: "Sin pedidos.",
                columns: [
                    { label: "Pedido", render: (p) => `#${p.id} · ${p.tiendaNombre}` },
                    { label: "Comprador", render: (p) => name(d.user, p.compradorId) },
                    { label: "Total", render: (p) => UI.money(p.total) },
                    { label: "Estado", render: (p) => UI.badge(p.estado, p.estado === "cancelado" ? "gray" : p.estado === "entregado" ? "green" : "blue") },
                    { label: "Fecha", render: (p) => UI.dateTime(p.fecha) }
                ]
            })
        );

    }


    function tabFondos(d) {

        return async (h) => UI.mount(h, 
            UI.table({
                rows: [...d.fondos].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))),
                empty: "Sin movimientos de fondos.",
                columns: [
                    { label: "Fecha", render: (f) => UI.date(f.fecha) },
                    { label: "Concepto", render: (f) => f.concepto },
                    { label: "Presupuesto", render: (f) => f.actividad || "—" },
                    { label: "Tipo", render: (f) => f.tipo === "ingreso" ? UI.badge("Ingreso", "green") : UI.badge("Egreso", "red") },
                    { label: "Monto", render: (f) => UI.money(f.monto) }
                ]
            }),
            el("h3", { class: "ui-subtitle", text: "Presupuestos" }),
            UI.table({
                rows: d.presupuestos,
                empty: "Sin presupuestos.",
                columns: [
                    { label: "Actividad", render: (p) => p.actividad },
                    { label: "Asignado", render: (p) => UI.money(p.monto) },
                    { label: "Ejercido", render: (p) => UI.money(d.fondos.filter((f) => f.tipo === "egreso" && f.actividad === p.actividad).reduce((s, f) => s + f.monto, 0)) }
                ]
            })
        );

    }


    function tabServicio(d) {

        const alumnos = d.users.filter((u) => u.rol === "Alumno" && u.activo);

        const horas = (id) => d.reportesServicio.filter((r) => r.alumnoId === id && r.estado === "aprobado").reduce((s, r) => s + r.horas, 0);

        return async (h) => UI.mount(h, UI.table({
            minWidth: 860,
            rows: alumnos,
            empty: "Sin alumnos activos.",
            columns: [
                { label: "Alumno", render: (a) => el("div", { class: "ui-cell-main" }, [el("strong", { text: a.nombre }), el("small", { text: a.codigo || "" })]) },
                { label: "Meta", render: (a) => `${(d.perfil.get(a.id) || {}).metaServicio || 0} h` },
                { label: "Aprobadas", render: (a) => `${horas(a.id)} h` },
                {
                    label: "Avance", render: (a) => {
                        const m = (d.perfil.get(a.id) || {}).metaServicio || 0;
                        const pct = m ? horas(a.id) / m * 100 : 0;
                        return el("div", { class: "ui-progress-row" }, [UI.progress(pct, pct >= 100 ? "green" : "blue"), el("small", { text: m ? `${UI.number(Math.min(100, pct))}%` : "Sin meta" })]);
                    }
                },
                { label: "Reportes pendientes", render: (a) => d.reportesServicio.filter((r) => r.alumnoId === a.id && r.estado === "pendiente").length },
                { label: "Titulación", render: (a) => (d.perfil.get(a.id) || {}).estatusTitulacion || "No iniciado" }
            ]
        }));

    }


    function tabTutorias(d) {

        const docentes = d.users.filter((u) => u.rol === "Docente" && u.activo);

        return async (h) => UI.mount(h, UI.table({
            minWidth: 820,
            rows: docentes,
            empty: "Sin docentes activos.",
            columns: [
                { label: "Docente", render: (x) => x.nombre },
                { label: "Cuota semanal", render: (x) => `${(d.perfil.get(x.id) || {}).cuotaTutoria || 0} h` },
                { label: "Validadas esta semana", render: (x) => `${d.tutorias.filter((t) => t.tutorId === x.id && t.validada && isThisWeek(t.fecha)).reduce((s, t) => s + (t.horas || 1), 0)} h` },
                { label: "Acumuladas", render: (x) => `${d.tutorias.filter((t) => t.tutorId === x.id && t.validada).reduce((s, t) => s + (t.horas || 1), 0)} h` },
                { label: "Pendientes", render: (x) => d.tutorias.filter((t) => t.tutorId === x.id && ["solicitada", "confirmada"].includes(t.estado)).length }
            ]
        }));

    }


    function tabCalificaciones(d) {

        const groups = new Map();

        d.calificaciones.forEach((c) => {
            const key = `${c.grupoId}-${c.materiaId}`;
            if (!groups.has(key)) groups.set(key, { grupoId: c.grupoId, materiaId: c.materiaId, docenteId: c.docenteId, notas: [] });
            groups.get(key).notas.push(c.calificacion);
        });

        const rows = [...groups.values()];

        return async (h) => UI.mount(h, UI.table({
            rows,
            empty: "Aún no hay calificaciones capturadas.",
            columns: [
                { label: "Grupo", render: (r) => name(d.grupo, r.grupoId) },
                { label: "Materia", render: (r) => name(d.materia, r.materiaId) },
                { label: "Docente", render: (r) => name(d.user, r.docenteId) },
                { label: "Capturas", render: (r) => r.notas.length },
                { label: "Promedio", render: (r) => { const avg = r.notas.reduce((s, n) => s + n, 0) / r.notas.length; return UI.badge(UI.number(avg, 1), avg >= 6 ? "green" : "red"); } },
                { label: "Reprobados", render: (r) => r.notas.filter((n) => n < 6).length }
            ]
        }));

    }


    function tabCorreos(d) {

        let tipo = "";
        const holder = el("div");
        const tipos = [...new Set(d.notificaciones.map((n) => n.tipo))].sort();

        const draw = () => UI.fill(holder, UI.table({
            minWidth: 900,
            rows: d.notificaciones.filter((n) => !tipo || n.tipo === tipo).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 200),
            empty: "Aún no se han generado correos.",
            columns: [
                { label: "Fecha", render: (n) => UI.dateTime(n.fecha) },
                { label: "Para", render: (n) => el("div", { class: "ui-cell-main" }, [el("strong", { text: name(d.user, n.usuarioId) }), el("small", { text: n.correo })]) },
                { label: "Tipo", render: (n) => UI.badge(n.tipo, "blue") },
                { label: "Asunto", render: (n) => n.asunto },
                { label: "Leído", render: (n) => n.leida ? UI.badge("Sí", "green") : UI.badge("No", "gray") }
            ]
        }));

        return async (h) => {
            UI.mount(h, 
                UI.notice("Registro de los correos automáticos (simulados) enviados por la plataforma. Se muestran los 200 más recientes.", "info"),
                UI.filters([{ type: "select", label: "Tipo", options: [{ value: "", label: "Todos" }, ...tipos], onchange: (v) => { tipo = v; draw(); } }]),
                holder
            );
            draw();
        };

    }


    /* ========================================================
       REGISTRO DEL MÓDULO
       ======================================================== */

    window.EscuelaModulo.register({

        name: "Vista supervisora",

        init: (context) => { ctx = context; },

        refresh: async () => {

            const d = await load();

            const alumnos = d.users.filter((u) => u.rol === "Alumno" && u.activo);
            const docentes = d.users.filter((u) => u.rol === "Docente" && u.activo);

            const conMeta = alumnos.filter((a) => (d.perfil.get(a.id) || {}).metaServicio);
            const servicio = conMeta.length
                ? conMeta.reduce((s, a) => {
                    const m = d.perfil.get(a.id).metaServicio;
                    const hrs = d.reportesServicio.filter((r) => r.alumnoId === a.id && r.estado === "aprobado").reduce((x, r) => x + r.horas, 0);
                    return s + Math.min(100, hrs / m * 100);
                }, 0) / conMeta.length
                : 0;

            const ventas = d.pedidos.filter((p) => p.estado !== "cancelado").reduce((s, p) => s + p.total, 0);
            const ingresos = d.fondos.filter((f) => f.tipo === "ingreso").reduce((s, f) => s + f.monto, 0);
            const egresos = d.fondos.filter((f) => f.tipo === "egreso").reduce((s, f) => s + f.monto, 0);

            const alerts = [];
            const pendTiendas = d.tiendas.filter((t) => t.estado === "pendiente").length;
            const pendReportes = d.reportesServicio.filter((r) => r.estado === "pendiente").length;
            const sinDisp = docentes.filter((x) => !d.horarios.some((h) => h.docenteId === x.id)).length;
            const borradores = d.horarios.filter((h) => !h.publicado).length;

            if (pendTiendas) alerts.push(`${pendTiendas} solicitud(es) de tienda esperan aprobación de Administración.`);
            if (pendReportes) alerts.push(`${pendReportes} reporte(s) de servicio social esperan validación de Vinculación.`);
            if (borradores) alerts.push(`${borradores} clase(s) de horario están en borrador sin publicar.`);
            if (sinDisp && docentes.length) alerts.push(`${sinDisp} docente(s) activo(s) no tienen clases asignadas.`);

            UI.fill(document.getElementById("module-root"), 
                UI.kpis([
                    { label: "Alumnos activos", value: alumnos.length, desc: `${d.grupos.length} grupos`, color: "icon-blue", icon: "users" },
                    { label: "Docentes activos", value: docentes.length, desc: `${d.horarios.filter((h) => h.publicado).length} h de clase publicadas`, color: "icon-teal", icon: "book" },
                    { label: "Tiendas activas", value: d.tiendas.filter((t) => t.estado === "activa").length, desc: `${pendTiendas} pendientes`, color: "icon-orange", icon: "store" },
                    { label: "Ventas en tienda", value: UI.money(ventas), desc: `${d.pedidos.filter((p) => p.estado !== "cancelado").length} pedidos`, color: "icon-green", icon: "money" },
                    { label: "Avance de servicio social", value: `${UI.number(servicio)}%`, desc: "Promedio de alumnos con meta", color: "icon-purple", icon: "check" },
                    { label: "Balance de fondos", value: UI.money(ingresos - egresos), desc: `Ingresos ${UI.money(ingresos)}`, color: "icon-blue", icon: "star" },
                    { label: "Tutorías esta semana", value: d.tutorias.filter((t) => t.validada && isThisWeek(t.fecha)).length, desc: "Validadas por docentes", color: "icon-teal", icon: "clock" },
                    { label: "Correos enviados", value: d.notificaciones.length, desc: `${d.notificaciones.filter((n) => !n.leida).length} sin leer`, color: "icon-red", icon: "mail" }
                ]),
                alerts.length
                    ? UI.card({ eyebrow: "ATENCIÓN", title: "Puntos que requieren seguimiento", body: el("ul", { class: "ui-alert-list" }, alerts.map((a) => el("li", { text: a }))) })
                    : UI.notice("No hay pendientes que requieran atención.", "success"),
                UI.card({
                    eyebrow: "CONSULTA DE SOLO LECTURA",
                    title: "Módulos operativos",
                    body: UI.tabs([
                        { id: "horarios", label: "Horarios", render: tabHorarios(d) },
                        { id: "tiendas", label: "Tiendas y ventas", render: tabTiendas(d) },
                        { id: "fondos", label: "Fondos", render: tabFondos(d) },
                        { id: "servicio", label: "Servicio social", render: tabServicio(d) },
                        { id: "tutorias", label: "Tutorías", render: tabTutorias(d) },
                        { id: "calificaciones", label: "Calificaciones", render: tabCalificaciones(d) },
                        { id: "correos", label: "Correos", render: tabCorreos(d) }
                    ], view.tab)
                })
            );

        }

    });


})();
