
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: administracion.js
   PORTAL DE ADMINISTRACIÓN

   - Generador de horarios (catálogos, asignación sin
     empalmes y publicación)
   - Aprobación de tiendas
   - Control de fondos y saldo virtual
   - Actividades internas
   ============================================================ */

(function () {

    "use strict";

    const UI = window.EscuelaUI;
    const C = window.EscuelaComun;
    const el = UI.el;

    window.EscuelaPortalSections = window.EscuelaPortalSections || [];

    const add = (section) => window.EscuelaPortalSections.push({
        roles: ["Administración"],
        group: "ADMINISTRACIÓN",
        ...section
    });


    /* ========================================================
       1. GENERADOR DE HORARIOS
       ======================================================== */

    add({
        id: "horarios",
        label: "Generador de horarios",
        icon: "calendar",
        permission: "horarios",

        render: async (container, ctx) => {

            const [catalogs, users, disponibilidades, horarios, perfiles] = await Promise.all([
                C.loadCatalogs(ctx.data),
                ctx.getUsers(),
                ctx.data.getAll("disponibilidad"),
                ctx.data.getAll("horarios"),
                ctx.data.getAll("perfiles")
            ]);

            const users_ = C.userMap(users);

            const docentes = users.filter((u) => u.rol === "Docente" && u.activo)
                .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

            const borradores = horarios.filter((h) => !h.publicado);

            const state = window.__adminHorarios = window.__adminHorarios || { docenteId: null, grupoId: null, tab: "asignacion" };

            if (!docentes.some((d) => d.id === state.docenteId)) {
                state.docenteId = docentes.length ? docentes[0].id : null;
            }

            if (!catalogs.grupos.some((g) => g.id === state.grupoId)) {
                state.grupoId = catalogs.grupos.length ? catalogs.grupos[0].id : null;
            }

            const options = (list) => list.map((item) => ({ value: item.id, label: item.nombre + (item.clave ? ` (${item.clave})` : "") }));

            // ---- Validación de empalmes

            function conflicts({ id, docenteId, grupoId, aulaId, dia, hora }) {

                const same = horarios.filter((h) => h.id !== id && h.dia === dia && h.hora === hora);

                const aula = same.find((h) => h.aulaId === aulaId);
                if (aula) {
                    return `El aula ${C.nameOf(catalogs.aula, aulaId)} ya está ocupada a esa hora por ${C.nameOf(catalogs.grupo, aula.grupoId)} (${C.nameOf(users_, aula.docenteId)}).`;
                }

                const grupo = same.find((h) => h.grupoId === grupoId);
                if (grupo) {
                    return `El grupo ${C.nameOf(catalogs.grupo, grupoId)} ya tiene ${C.nameOf(catalogs.materia, grupo.materiaId)} a esa hora.`;
                }

                const docente = same.find((h) => h.docenteId === docenteId);
                if (docente) {
                    return "El docente ya tiene una clase asignada a esa hora.";
                }

                return null;

            }

            async function assign(docenteId, dia, hora, existing) {

                if (!catalogs.materias.length || !catalogs.aulas.length || !catalogs.grupos.length) {
                    ctx.toast("Primero registra materias, aulas y grupos en la pestaña «Catálogos».", "warning");
                    return;
                }

                const saved = await UI.form({
                    eyebrow: "ASIGNACIÓN",
                    title: `${C.nameOf(users_, docenteId)}`,
                    intro: `${UI.DAYS[dia - 1].label} · ${UI.hourLabel(hora)}`,
                    values: existing || { materiaId: catalogs.materias[0].id, grupoId: state.grupoId, aulaId: catalogs.aulas[0].id },
                    fields: [
                        { name: "materiaId", label: "Materia", type: "select", options: options(catalogs.materias), full: true },
                        { name: "grupoId", label: "Grupo", type: "select", options: options(catalogs.grupos) },
                        { name: "aulaId", label: "Aula", type: "select", options: options(catalogs.aulas) }
                    ],
                    submitLabel: existing ? "Guardar cambios" : "Asignar",
                    onSubmit: async (d) => {
                        const record = {
                            ...(existing || {}),
                            docenteId,
                            dia,
                            hora,
                            materiaId: Number(d.materiaId),
                            grupoId: Number(d.grupoId),
                            aulaId: Number(d.aulaId),
                            publicado: false,
                            actualizadoEn: new Date().toISOString()
                        };
                        const problem = conflicts(record);
                        if (problem) throw new Error(`Empalme detectado: ${problem}`);
                        if (existing) await ctx.data.put("horarios", record);
                        else await ctx.data.add("horarios", record);
                    }
                });

                if (saved) {
                    ctx.toast("Clase asignada como borrador. Publica para que sea oficial.");
                    ctx.rerender();
                }

            }

            async function manage(h) {

                let action = null;

                await UI.show({
                    eyebrow: h.publicado ? "CLASE PUBLICADA" : "BORRADOR",
                    title: C.nameOf(catalogs.materia, h.materiaId),
                    content: UI.details([
                        ["Docente", C.nameOf(users_, h.docenteId)],
                        ["Grupo", C.nameOf(catalogs.grupo, h.grupoId)],
                        ["Aula", C.nameOf(catalogs.aula, h.aulaId)],
                        ["Horario", `${UI.DAYS[h.dia - 1].label} · ${UI.hourLabel(h.hora)}`]
                    ]),
                    footer: [
                        el("button", { type: "button", class: "button-danger", onclick: () => { action = "remove"; UI.closeDialog(); } }, "Quitar asignación"),
                        el("button", { type: "button", class: "button-secondary", onclick: () => { action = "edit"; UI.closeDialog(); } }, "Editar"),
                        el("button", { type: "button", class: "button-primary", onclick: () => UI.closeDialog() }, "Cerrar")
                    ]
                });

                if (action === "edit") {
                    await assign(h.docenteId, h.dia, h.hora, h);
                } else if (action === "remove") {
                    await ctx.data.remove("horarios", h.id);
                    if (h.publicado) {
                        await ctx.data.notify(users_.get(h.docenteId), "Cambio en tu horario",
                            `Se retiró ${C.nameOf(catalogs.materia, h.materiaId)} (${C.nameOf(catalogs.grupo, h.grupoId)}) del ${UI.DAYS[h.dia - 1].label} ${UI.hourLabel(h.hora)}.`, "horario");
                    }
                    ctx.toast("Asignación eliminada.");
                    ctx.rerender();
                }

            }

            async function publish() {

                if (!borradores.length) {
                    ctx.toast("No hay cambios por publicar.", "warning");
                    return;
                }

                if (!(await UI.confirm({
                    title: "Publicar horarios",
                    message: `Se publicarán ${borradores.length} clase(s). Los docentes y alumnos de los grupos afectados recibirán un correo.`,
                    confirmLabel: "Publicar"
                }))) return;

                for (const h of borradores) {
                    await ctx.data.put("horarios", { ...h, publicado: true, publicadoEn: new Date().toISOString() });
                }

                const docentesIds = new Set(borradores.map((h) => h.docenteId));
                const gruposIds = new Set(borradores.map((h) => h.grupoId));

                await ctx.data.notifyMany([...docentesIds].map((id) => users_.get(id)).filter(Boolean),
                    "Horario publicado", "Administración publicó tu horario oficial. Consúltalo en «Mi horario».", "horario");

                const alumnos = users.filter((u) => u.rol === "Alumno" && u.activo &&
                    perfiles.some((p) => p.usuarioId === u.id && gruposIds.has(Number(p.grupoId))));

                await ctx.data.notifyMany(alumnos, "Horario de clases publicado",
                    "Se publicó el horario de tu grupo. Consúltalo en «Mi horario y calendario».", "horario");

                await ctx.audit("horarios_publicados", { modulo: "Generador de horarios", clases: borradores.length });

                ctx.toast("Horarios publicados y notificados.");
                ctx.rerender();

            }

            // ---- Pestaña: asignación por docente

            async function renderAsignacion(holder) {

                if (!docentes.length) {
                    UI.mount(holder, UI.empty("Sin docentes", "Vinculación o Coordinación deben registrar docentes.", "○"));
                    return;
                }

                const docenteId = state.docenteId;
                const disp = disponibilidades.find((d) => d.docenteId === docenteId);
                const available = new Set(disp ? disp.bloques : []);
                const own = new Map(horarios.filter((h) => h.docenteId === docenteId).map((h) => [UI.blockKey(h.dia, h.hora), h]));

                UI.mount(holder, 
                    UI.filters([{
                        type: "select", label: "Docente", value: docenteId,
                        options: docentes.map((d) => ({ value: d.id, label: d.nombre })),
                        onchange: (v) => { state.docenteId = Number(v); ctx.rerender(); }
                    }]),
                    el("div", { class: "ui-inline-stats" }, [
                        el("span", {}, ["Horas disponibles: ", el("strong", { text: available.size })]),
                        el("span", {}, ["Asignadas: ", el("strong", { text: own.size })]),
                        el("span", {}, ["Libres: ", el("strong", { text: [...available].filter((k) => !own.has(k)).length })])
                    ]),
                    !disp ? UI.notice("Este docente aún no registra su disponibilidad. Solo se pueden asignar las horas que el docente marque como libres.", "warning") : null,
                    UI.legend([["is-available", "Disponible (clic para asignar)"], ["is-class", "Publicada"], ["is-draft", "Borrador"], ["", "No disponible"]]),
                    UI.weekGrid({
                        cell: (dia, hora) => {
                            const key = UI.blockKey(dia, hora);
                            const h = own.get(key);
                            if (h) {
                                return {
                                    className: h.publicado ? "is-class" : "is-draft",
                                    content: [el("strong", { text: C.nameOf(catalogs.materia, h.materiaId) }), el("small", { text: `${C.nameOf(catalogs.grupo, h.grupoId)} · ${C.nameOf(catalogs.aula, h.aulaId)}` })],
                                    onclick: () => manage(h)
                                };
                            }
                            if (available.has(key)) {
                                return { className: "is-available", content: "Disponible", onclick: () => assign(docenteId, dia, hora, null) };
                            }
                            return {};
                        }
                    })
                );

            }

            // ---- Pestaña: vista por grupo

            async function renderGrupo(holder) {

                if (!state.grupoId) {
                    UI.mount(holder, UI.empty("Sin grupos", "Registra grupos en la pestaña «Catálogos».", "○"));
                    return;
                }

                const byBlock = new Map(horarios.filter((h) => h.grupoId === state.grupoId).map((h) => [UI.blockKey(h.dia, h.hora), h]));

                UI.mount(holder, 
                    UI.filters([{
                        type: "select", label: "Grupo", value: state.grupoId,
                        options: catalogs.grupos.map((g) => ({ value: g.id, label: g.nombre })),
                        onchange: (v) => { state.grupoId = Number(v); state.tab = "grupo"; ctx.rerender(); }
                    }]),
                    UI.legend([["is-class", "Publicada"], ["is-draft", "Borrador"]]),
                    UI.weekGrid({
                        cell: (dia, hora) => {
                            const h = byBlock.get(UI.blockKey(dia, hora));
                            return h ? {
                                className: h.publicado ? "is-class" : "is-draft",
                                content: [el("strong", { text: C.nameOf(catalogs.materia, h.materiaId) }), el("small", { text: `${C.nameOf(users_, h.docenteId)} · ${C.nameOf(catalogs.aula, h.aulaId)}` })],
                                onclick: () => manage(h)
                            } : {};
                        }
                    })
                );

            }

            // ---- Pestaña: catálogos

            function catalogTable(store, title, fields, columns, inUse) {

                const list = catalogs[store];

                async function edit(item) {
                    const saved = await UI.form({
                        eyebrow: "CATÁLOGOS", title: item ? `Editar ${title}` : `Nuevo registro: ${title}`,
                        values: item || {}, fields,
                        onSubmit: async (d) => {
                            const name = d.nombre.trim();
                            if (catalogs[store].some((x) => UI.normalize(x.nombre) === UI.normalize(name) && (!item || x.id !== item.id))) {
                                throw new Error("Ya existe un registro con ese nombre.");
                            }
                            const record = { ...(item || {}), ...d, nombre: name };
                            if (item) await ctx.data.put(store, record);
                            else await ctx.data.add(store, record);
                        }
                    });
                    if (saved) { ctx.toast("Catálogo actualizado."); ctx.rerender(); }
                }

                async function remove(item) {
                    if (inUse(item)) {
                        ctx.toast("No se puede eliminar: está en uso en horarios o perfiles.", "error");
                        return;
                    }
                    if (!(await UI.confirm({ title: "Eliminar registro", message: `¿Eliminar «${item.nombre}»?`, confirmLabel: "Eliminar", danger: true }))) return;
                    await ctx.data.remove(store, item.id);
                    ctx.toast("Registro eliminado.");
                    ctx.rerender();
                }

                return UI.card({
                    eyebrow: "CATÁLOGO",
                    title: `${title.charAt(0).toUpperCase() + title.slice(1)}s (${list.length})`,
                    actions: [UI.button("+ Agregar", () => edit(null), "primary")],
                    body: UI.table({
                        rows: list,
                        empty: "Sin registros.",
                        columns: [
                            ...columns,
                            { label: "Acciones", render: (item) => UI.actions(UI.smallButton("Editar", () => edit(item), "edit"), UI.smallButton("Eliminar", () => remove(item), "delete")) }
                        ]
                    })
                });

            }

            async function renderCatalogos(holder) {

                UI.mount(holder, 
                    catalogTable("materias", "materia",
                        [
                            { name: "nombre", label: "Nombre", required: true, full: true },
                            { name: "clave", label: "Clave", maxlength: 20 },
                            { name: "horasSemana", label: "Horas por semana", type: "number", min: 1, max: 20 }
                        ],
                        [
                            { label: "Materia", render: (m) => m.nombre },
                            { label: "Clave", render: (m) => m.clave || "—" },
                            { label: "Horas/semana", render: (m) => m.horasSemana || "—" },
                            { label: "Asignadas", render: (m) => horarios.filter((h) => h.materiaId === m.id).length }
                        ],
                        (m) => horarios.some((h) => h.materiaId === m.id)),
                    catalogTable("aulas", "aula",
                        [
                            { name: "nombre", label: "Nombre", required: true, full: true },
                            { name: "tipo", label: "Tipo", type: "select", options: ["Salón", "Laboratorio", "Centro de cómputo", "Taller", "Auditorio"] },
                            { name: "capacidad", label: "Capacidad", type: "number", min: 1, max: 500 }
                        ],
                        [
                            { label: "Aula", render: (a) => a.nombre },
                            { label: "Tipo", render: (a) => a.tipo || "—" },
                            { label: "Capacidad", render: (a) => a.capacidad || "—" },
                            { label: "Ocupación", render: (a) => `${horarios.filter((h) => h.aulaId === a.id).length} h/semana` }
                        ],
                        (a) => horarios.some((h) => h.aulaId === a.id)),
                    catalogTable("grupos", "grupo",
                        [
                            { name: "nombre", label: "Nombre del grupo", required: true, full: true, placeholder: "Ej. 02SCISI" },
                            { name: "carrera", label: "Carrera" },
                            { name: "semestre", label: "Semestre", type: "number", min: 1, max: 14 }
                        ],
                        [
                            { label: "Grupo", render: (g) => g.nombre },
                            { label: "Carrera", render: (g) => g.carrera || "—" },
                            { label: "Semestre", render: (g) => g.semestre || "—" },
                            { label: "Alumnos", render: (g) => perfiles.filter((p) => Number(p.grupoId) === g.id).length }
                        ],
                        (g) => horarios.some((h) => h.grupoId === g.id) || perfiles.some((p) => Number(p.grupoId) === g.id))
                );

            }

            UI.mount(container, 
                UI.header({
                    eyebrow: "ADMINISTRACIÓN",
                    title: "Generador de horarios",
                    description: "Paso 1: el docente marca su disponibilidad. Paso 2: aquí asignas materia, grupo y aula solo en sus horas libres; el sistema impide empalmes.",
                    actions: [UI.button(`Publicar horarios${borradores.length ? ` (${borradores.length})` : ""}`, publish, "primary", { disabled: !borradores.length })]
                }),
                UI.kpis([
                    { label: "Clases publicadas", value: horarios.filter((h) => h.publicado).length, desc: "Horas por semana", color: "icon-green", icon: "check" },
                    { label: "Borradores", value: borradores.length, desc: "Pendientes de publicar", color: "icon-orange", icon: "clock" },
                    { label: "Docentes con disponibilidad", value: `${disponibilidades.filter((d) => docentes.some((x) => x.id === d.docenteId)).length}/${docentes.length}`, desc: "Registraron horas libres", color: "icon-blue", icon: "users" },
                    { label: "Catálogos", value: `${catalogs.materias.length} · ${catalogs.aulas.length} · ${catalogs.grupos.length}`, desc: "Materias · aulas · grupos", color: "icon-purple", icon: "book" }
                ]),
                UI.card({
                    body: UI.tabs([
                        { id: "asignacion", label: "Asignación por docente", render: renderAsignacion },
                        { id: "grupo", label: "Vista por grupo", render: renderGrupo },
                        { id: "catalogos", label: "Catálogos", render: renderCatalogos }
                    ], state.tab)
                })
            );

            state.tab = "asignacion";

        }
    });


    /* ========================================================
       2. APROBACIÓN DE TIENDAS
       ======================================================== */

    add({
        id: "tiendas",
        label: "Aprobación de tiendas",
        icon: "store",
        permission: "tiendas",

        render: async (container, ctx) => {

            const [tiendas, productos, pedidos, users] = await Promise.all([
                ctx.data.getAll("tiendas"),
                ctx.data.getAll("productos"),
                ctx.data.getAll("pedidos"),
                ctx.getUsers()
            ]);

            const users_ = C.userMap(users);

            tiendas.sort((a, b) => String(b.solicitadoEn).localeCompare(String(a.solicitadoEn)));

            const STATES = {
                pendiente: ["Pendiente", "orange"],
                activa: ["Activa", "green"],
                rechazada: ["Rechazada", "red"],
                suspendida: ["Suspendida", "gray"]
            };

            async function resolve(tienda, estado) {

                const needsReason = estado === "rechazada" || estado === "suspendida";

                const saved = await UI.form({
                    eyebrow: "APROBACIÓN DE TIENDAS",
                    title: `${{ activa: "Aprobar", rechazada: "Rechazar", suspendida: "Suspender" }[estado]} «${tienda.nombre}»`,
                    intro: `Solicitante: ${C.nameOf(users_, tienda.alumnoId)}. ${tienda.descripcion}`,
                    fields: [{ name: "motivo", label: needsReason ? "Motivo" : "Comentario (opcional)", type: "textarea", full: true, required: needsReason }],
                    submitLabel: "Confirmar",
                    onSubmit: async (d) => {
                        const now = new Date().toISOString();
                        await ctx.data.put("tiendas", {
                            ...tienda, estado, motivo: d.motivo, revisadoPor: ctx.user.id, revisadoEn: now,
                            aprobadaEn: estado === "activa" ? (tienda.aprobadaEn || now) : tienda.aprobadaEn
                        });
                        const mensajes = {
                            activa: `¡Tu tienda «${tienda.nombre}» fue aprobada! Ya es visible en el catálogo. Agrega tus productos en «Mi tienda».`,
                            rechazada: `Tu solicitud de tienda «${tienda.nombre}» fue rechazada.\nMotivo: ${d.motivo}`,
                            suspendida: `Tu tienda «${tienda.nombre}» fue suspendida.\nMotivo: ${d.motivo}`
                        };
                        await ctx.data.notify(users_.get(tienda.alumnoId), `Tienda ${STATES[estado][0].toLowerCase()}: ${tienda.nombre}`, mensajes[estado], "tienda");
                        await ctx.audit(`tienda_${estado === "activa" ? "aprobada" : estado}`, { modulo: "Aprobación de tiendas", tiendaId: tienda.id, nombre: tienda.nombre });
                    }
                });

                if (saved) { ctx.toast("Solicitud resuelta."); ctx.rerender(); }

            }

            function detail(t) {
                const own = productos.filter((p) => p.tiendaId === t.id);
                const ventas = pedidos.filter((p) => p.tiendaId === t.id && p.estado !== "cancelado");
                UI.show({
                    eyebrow: "DETALLE DE TIENDA",
                    title: t.nombre,
                    content: UI.details([
                        ["Estudiante", C.nameOf(users_, t.alumnoId)],
                        ["Estado", UI.badge(...STATES[t.estado])],
                        ["Categoría", t.categoria],
                        ["Descripción", t.descripcion],
                        ["Horario", t.horario || "—"],
                        ["Solicitada", UI.dateTime(t.solicitadoEn)],
                        ["Productos", own.length],
                        ["Ventas", `${UI.money(ventas.reduce((s, p) => s + p.total, 0))} (${ventas.length} pedidos)`],
                        t.motivo ? ["Último comentario", t.motivo] : null
                    ])
                });
            }

            const table = (rows) => UI.table({
                minWidth: 900,
                rows,
                empty: "No hay tiendas en esta bandeja.",
                columns: [
                    { label: "Tienda", render: (t) => el("div", { class: "ui-cell-main" }, [el("strong", { text: t.nombre }), el("small", { text: `${t.categoria} · ${t.horario || "sin horario"}` })]) },
                    { label: "Estudiante", render: (t) => C.nameOf(users_, t.alumnoId) },
                    { label: "Solicitud", render: (t) => UI.date(t.solicitadoEn) },
                    { label: "Estado", render: (t) => UI.badge(...STATES[t.estado]) },
                    {
                        label: "Acciones",
                        render: (t) => UI.actions(
                            UI.smallButton("Ver", () => detail(t), "credentials"),
                            t.estado === "pendiente" ? UI.smallButton("Aprobar", () => resolve(t, "activa"), "enable") : null,
                            t.estado === "pendiente" ? UI.smallButton("Rechazar", () => resolve(t, "rechazada"), "delete") : null,
                            t.estado === "activa" ? UI.smallButton("Suspender", () => resolve(t, "suspendida"), "disable") : null,
                            t.estado === "suspendida" ? UI.smallButton("Reactivar", () => resolve(t, "activa"), "enable") : null
                        )
                    }
                ]
            });

            const pendientes = tiendas.filter((t) => t.estado === "pendiente");

            UI.mount(container, 
                UI.header({
                    eyebrow: "ADMINISTRACIÓN",
                    title: "Aprobación de tiendas",
                    description: "Ninguna tienda estudiantil es pública hasta que la apruebas aquí."
                }),
                UI.kpis([
                    { label: "Solicitudes pendientes", value: pendientes.length, desc: "Por revisar", color: "icon-orange", icon: "alert" },
                    { label: "Tiendas activas", value: tiendas.filter((t) => t.estado === "activa").length, desc: "Visibles en el catálogo", color: "icon-green", icon: "store" },
                    { label: "Rechazadas o suspendidas", value: tiendas.filter((t) => ["rechazada", "suspendida"].includes(t.estado)).length, desc: "No visibles", color: "icon-red", icon: "alert" },
                    { label: "Ventas totales", value: UI.money(pedidos.filter((p) => p.estado !== "cancelado").reduce((s, p) => s + p.total, 0)), desc: "Saldo virtual", color: "icon-blue", icon: "money" }
                ]),
                UI.card({
                    body: UI.tabs([
                        { id: "pendientes", label: "Bandeja de solicitudes", count: pendientes.length, render: async (h) => UI.mount(h, table(pendientes)) },
                        { id: "todas", label: "Todas las tiendas", count: tiendas.length, render: async (h) => UI.mount(h, table(tiendas)) }
                    ])
                })
            );

        }
    });


    /* ========================================================
       3. CONTROL DE FONDOS
       ======================================================== */

    add({
        id: "fondos",
        label: "Control de fondos",
        icon: "money",
        permission: "fondos",

        render: async (container, ctx) => {

            const [fondos, presupuestos, carteras, users, pedidos] = await Promise.all([
                ctx.data.getAll("fondos"),
                ctx.data.getAll("presupuestos"),
                ctx.data.getAll("carteras"),
                ctx.getUsers(),
                ctx.data.getAll("pedidos")
            ]);

            fondos.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));

            const ingresos = fondos.filter((f) => f.tipo === "ingreso").reduce((s, f) => s + f.monto, 0);
            const egresos = fondos.filter((f) => f.tipo === "egreso").reduce((s, f) => s + f.monto, 0);

            const saldoDe = new Map(carteras.map((c) => [c.usuarioId, c.saldo]));

            const alumnos = users.filter((u) => u.rol === "Alumno" && u.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

            const actividades = presupuestos.map((p) => p.actividad);

            async function movimiento(item) {
                const saved = await UI.form({
                    eyebrow: "CONTROL DE FONDOS",
                    title: item ? "Editar movimiento" : "Registrar movimiento",
                    values: item || { tipo: "ingreso", fecha: UI.todayKey() },
                    fields: [
                        { name: "tipo", label: "Tipo", type: "select", options: [{ value: "ingreso", label: "Ingreso" }, { value: "egreso", label: "Egreso" }] },
                        { name: "fecha", label: "Fecha", type: "date", required: true },
                        { name: "concepto", label: "Concepto", required: true, full: true, maxlength: 150 },
                        { name: "monto", label: "Monto (MXN)", type: "number", min: 0.01, step: 0.01, required: true },
                        { name: "actividad", label: "Presupuesto / actividad", type: "select", options: [{ value: "", label: "Sin asignar" }, ...actividades] }
                    ],
                    onSubmit: async (d) => {
                        const record = { ...(item || {}), ...d, monto: ctx.data.roundMoney(d.monto), registradoPor: ctx.user.id };
                        if (item) await ctx.data.put("fondos", record);
                        else await ctx.data.add("fondos", record);
                        await ctx.audit(item ? "fondo_actualizado" : "fondo_registrado", { modulo: "Control de fondos", tipo: d.tipo, monto: record.monto, concepto: d.concepto });
                    }
                });
                if (saved) { ctx.toast("Movimiento guardado."); ctx.rerender(); }
            }

            async function presupuesto(item) {
                const saved = await UI.form({
                    eyebrow: "PRESUPUESTOS",
                    title: item ? "Editar presupuesto" : "Nuevo presupuesto",
                    values: item || {},
                    fields: [
                        { name: "actividad", label: "Actividad", required: true, full: true, maxlength: 100 },
                        { name: "monto", label: "Monto asignado (MXN)", type: "number", min: 0, step: 0.01, required: true },
                        { name: "descripcion", label: "Descripción", type: "textarea", full: true, rows: 2 }
                    ],
                    onSubmit: async (d) => {
                        if (presupuestos.some((p) => UI.normalize(p.actividad) === UI.normalize(d.actividad) && (!item || p.id !== item.id))) {
                            throw new Error("Ya existe un presupuesto con ese nombre.");
                        }
                        const record = { ...(item || {}), ...d, monto: ctx.data.roundMoney(d.monto) };
                        if (item) await ctx.data.put("presupuestos", record);
                        else await ctx.data.add("presupuestos", record);
                    }
                });
                if (saved) { ctx.toast("Presupuesto guardado."); ctx.rerender(); }
            }

            async function recargar(alumno) {
                const saved = await UI.form({
                    eyebrow: "SALDO VIRTUAL DE PRUEBA",
                    title: `Recargar a ${alumno.nombre}`,
                    intro: `Saldo actual: ${UI.money(saldoDe.get(alumno.id) || 0)}`,
                    values: { monto: 100 },
                    fields: [
                        { name: "monto", label: "Monto (MXN)", type: "number", min: -5000, max: 5000, step: 0.01, required: true, help: "Usa un valor negativo para hacer un ajuste a la baja." },
                        { name: "referencia", label: "Referencia", full: true, maxlength: 100 }
                    ],
                    submitLabel: "Aplicar",
                    onSubmit: async (d) => {
                        if (!d.monto) throw new Error("El monto no puede ser cero.");
                        const saldo = await ctx.data.moverSaldo(alumno.id, d.monto, d.monto > 0 ? "recarga" : "ajuste", d.referencia || "Recarga de Administración");
                        await ctx.data.notify(alumno, d.monto > 0 ? "Recarga de saldo virtual" : "Ajuste de saldo virtual",
                            `Se aplicó ${UI.money(d.monto)} a tu cartera. Saldo actual: ${UI.money(saldo)}.`, "pedido");
                        await ctx.audit("saldo_recargado", { modulo: "Control de fondos", cuenta: alumno.correo, monto: d.monto });
                    }
                });
                if (saved) { ctx.toast("Saldo actualizado."); ctx.rerender(); }
            }

            const ventas = pedidos.filter((p) => p.estado !== "cancelado").reduce((s, p) => s + p.total, 0);

            UI.mount(container, 
                UI.header({
                    eyebrow: "ADMINISTRACIÓN",
                    title: "Control de fondos",
                    description: "Ingresos y egresos internos, presupuestos por actividad y saldo virtual de prueba para la tienda escolar.",
                    actions: [UI.button("+ Registrar movimiento", () => movimiento(null), "primary")]
                }),
                UI.kpis([
                    { label: "Ingresos", value: UI.money(ingresos), desc: `${fondos.filter((f) => f.tipo === "ingreso").length} movimientos`, color: "icon-green", icon: "money" },
                    { label: "Egresos", value: UI.money(egresos), desc: `${fondos.filter((f) => f.tipo === "egreso").length} movimientos`, color: "icon-red", icon: "money" },
                    { label: "Balance", value: UI.money(ingresos - egresos), desc: "Ingresos − egresos", color: "icon-blue", icon: "star" },
                    { label: "Saldo virtual en circulación", value: UI.money(carteras.reduce((s, c) => s + c.saldo, 0)), desc: `Ventas en tienda: ${UI.money(ventas)}`, color: "icon-purple", icon: "store" }
                ]),
                UI.card({
                    body: UI.tabs([
                        {
                            id: "movimientos", label: "Ingresos y egresos", count: fondos.length,
                            render: async (h) => UI.mount(h, UI.table({
                                rows: fondos,
                                empty: "Sin movimientos registrados.",
                                columns: [
                                    { label: "Fecha", render: (f) => UI.date(f.fecha) },
                                    { label: "Concepto", render: (f) => el("div", { class: "ui-cell-main" }, [el("strong", { text: f.concepto }), el("small", { text: f.actividad || "Sin presupuesto" })]) },
                                    { label: "Tipo", render: (f) => f.tipo === "ingreso" ? UI.badge("Ingreso", "green") : UI.badge("Egreso", "red") },
                                    { label: "Monto", render: (f) => el("span", { class: f.tipo === "egreso" ? "ui-text-danger" : "ui-text-success", text: UI.money(f.tipo === "egreso" ? -f.monto : f.monto) }) },
                                    {
                                        label: "Acciones", render: (f) => UI.actions(
                                            UI.smallButton("Editar", () => movimiento(f), "edit"),
                                            UI.smallButton("Eliminar", async () => {
                                                if (!(await UI.confirm({ title: "Eliminar movimiento", message: `¿Eliminar «${f.concepto}»?`, confirmLabel: "Eliminar", danger: true }))) return;
                                                await ctx.data.remove("fondos", f.id);
                                                await ctx.audit("fondo_eliminado", { modulo: "Control de fondos", concepto: f.concepto, monto: f.monto });
                                                ctx.toast("Movimiento eliminado."); ctx.rerender();
                                            }, "delete"))
                                    }
                                ]
                            }))
                        },
                        {
                            id: "presupuestos", label: "Presupuestos", count: presupuestos.length,
                            render: async (h) => UI.mount(h, 
                                el("div", { class: "ui-toolbar" }, UI.button("+ Nuevo presupuesto", () => presupuesto(null), "primary")),
                                UI.table({
                                    rows: presupuestos,
                                    empty: "Sin presupuestos.",
                                    columns: [
                                        { label: "Actividad", render: (p) => el("div", { class: "ui-cell-main" }, [el("strong", { text: p.actividad }), el("small", { text: p.descripcion || "" })]) },
                                        { label: "Asignado", render: (p) => UI.money(p.monto) },
                                        { label: "Ejercido", render: (p) => UI.money(fondos.filter((f) => f.tipo === "egreso" && f.actividad === p.actividad).reduce((s, f) => s + f.monto, 0)) },
                                        {
                                            label: "Uso", render: (p) => {
                                                const used = fondos.filter((f) => f.tipo === "egreso" && f.actividad === p.actividad).reduce((s, f) => s + f.monto, 0);
                                                const pct = p.monto ? used / p.monto * 100 : 0;
                                                return el("div", { class: "ui-progress-row" }, [UI.progress(pct, pct > 100 ? "red" : pct > 80 ? "orange" : "green"), el("small", { text: `${UI.number(pct)}%` })]);
                                            }
                                        },
                                        { label: "Acciones", render: (p) => UI.smallButton("Editar", () => presupuesto(p), "edit") }
                                    ]
                                })
                            )
                        },
                        {
                            id: "saldo", label: "Saldo virtual de prueba",
                            render: async (h) => UI.mount(h, 
                                UI.notice("Saldo ficticio para simular pagos en la tienda escolar. No representa dinero real.", "info"),
                                UI.table({
                                    rows: alumnos,
                                    empty: "No hay alumnos activos.",
                                    columns: [
                                        { label: "Alumno", render: (a) => el("div", { class: "ui-cell-main" }, [el("strong", { text: a.nombre }), el("small", { text: a.codigo || a.correo })]) },
                                        { label: "Saldo", render: (a) => UI.money(saldoDe.get(a.id) || 0) },
                                        { label: "Acciones", render: (a) => UI.smallButton("Recargar / ajustar", () => recargar(a), "enable") }
                                    ]
                                })
                            )
                        }
                    ])
                })
            );

        }
    });


    /* ========================================================
       4. ACTIVIDADES INTERNAS
       ======================================================== */

    add({
        id: "actividades",
        label: "Actividades internas",
        icon: "alert",
        permission: "actividades",

        render: (container, ctx) => C.avisosManager(container, ctx, {
            eyebrow: "ADMINISTRACIÓN",
            title: "Actividades internas",
            description: "Avisos operativos, mantenimiento, torneos y eventos internos del campus.",
            categories: ["Administrativo", "Mantenimiento", "Eventos", "General"],
            notifyType: "aviso",
            moduleName: "Actividades internas"
        })
    });


})();
