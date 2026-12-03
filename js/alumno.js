
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: alumno.js
   PORTAL DEL ALUMNO

   - Mi horario y calendario
   - Tareas y proyectos
   - Tutorías
   - Servicio social y titulación
   - Tienda escolar (comprador)
   - Mi tienda (emprendedor)
   (Inicio/Avisos y Mi perfil vienen de portal.js y
    secciones-comunes.js)
   ============================================================ */

(function () {

    "use strict";

    const UI = window.EscuelaUI;
    const C = window.EscuelaComun;
    const el = UI.el;

    const MAX_FILE = 5 * 1024 * 1024;

    window.EscuelaPortalSections = window.EscuelaPortalSections || [];

    const add = (section) => window.EscuelaPortalSections.push({
        roles: ["Alumno"],
        group: "ESTUDIANTE",
        ...section
    });

    // Carrito en memoria: { tiendaId, items: Map(productoId -> cantidad) }
    const cart = { tiendaId: null, items: new Map() };


    /* ========================================================
       1. AUXILIARES
       ======================================================== */

    async function getContext(ctx) {

        const [perfil, catalogs] = await Promise.all([
            ctx.data.getPerfil(ctx.user.id),
            C.loadCatalogs(ctx.data)
        ]);

        return { perfil, catalogs, grupoId: Number(perfil.grupoId) || null };

    }


    function addDays(date, days) {

        const copy = new Date(date);

        copy.setDate(copy.getDate() + days);

        return copy;

    }


    /* ========================================================
       2. MI HORARIO Y CALENDARIO
       ======================================================== */

    add({
        id: "horario",
        label: "Mi horario y calendario",
        icon: "calendar",

        render: async (container, ctx) => {

            const { catalogs, grupoId } = await getContext(ctx);

            const [horarios, actividades, eventos, tutorias, entregas, users] = await Promise.all([
                grupoId ? ctx.data.getByIndex("horarios", "grupoId", grupoId) : [],
                grupoId ? ctx.data.getByIndex("actividades", "grupoId", grupoId) : [],
                ctx.db.eventos.getAll(),
                ctx.data.getByIndex("tutorias", "alumnoId", ctx.user.id),
                ctx.data.getByIndex("entregas", "alumnoId", ctx.user.id),
                ctx.getUsers()
            ]);

            const users_ = C.userMap(users);

            const published = horarios.filter((h) => h.publicado);

            const byBlock = new Map(published.map((h) => [UI.blockKey(h.dia, h.hora), h]));

            const today = UI.todayKey();

            const delivered = new Set(entregas.map((e) => e.actividadId));

            const agenda = [
                ...actividades.filter((a) => a.fechaLimite >= today).map((a) => ({
                    fecha: a.fechaLimite,
                    tipo: delivered.has(a.id) ? ["Entregada", "green"] : ["Entrega", "orange"],
                    titulo: a.titulo,
                    detalle: C.nameOf(catalogs.materia, a.materiaId)
                })),
                ...eventos.filter((e) => {
                    const key = String(e.fechaInicio || "").slice(0, 10);
                    const aud = e.destinatarios || [];
                    return key >= today && e.estado !== "cancelado" && e.cancelado !== true &&
                        (!aud.length || aud.includes("Todos") || aud.includes("Alumno"));
                }).map((e) => ({
                    fecha: String(e.fechaInicio).slice(0, 10),
                    tipo: [e.categoria || "Evento", e.categoria === "Examen" ? "red" : "teal"],
                    titulo: e.titulo,
                    detalle: e.ubicacion || e.descripcion || ""
                })),
                ...tutorias.filter((t) => t.fecha >= today && ["solicitada", "confirmada"].includes(t.estado)).map((t) => ({
                    fecha: t.fecha,
                    tipo: ["Tutoría", "purple"],
                    titulo: t.tema,
                    detalle: `${t.hora} h · ${C.nameOf(users_, t.tutorId)}`
                }))
            ].sort((a, b) => a.fecha.localeCompare(b.fecha));

            UI.mount(container, 
                UI.header({
                    eyebrow: "ESTUDIANTE",
                    title: "Mi horario y calendario",
                    description: grupoId
                        ? `Grupo ${C.nameOf(catalogs.grupo, grupoId)}`
                        : "Aún no tienes grupo asignado."
                }),
                !grupoId ? UI.notice("Vinculación todavía no te asigna un grupo; cuando lo haga verás aquí tu horario.", "warning") : null,
                grupoId && !published.length ? UI.notice("El horario de tu grupo aún no se publica.", "info") : null,
                UI.card({
                    eyebrow: "CLASES",
                    title: "Horario semanal",
                    body: UI.weekGrid({
                        cell: (dia, hora) => {
                            const h = byBlock.get(UI.blockKey(dia, hora));
                            return h ? {
                                className: "is-class",
                                content: [
                                    el("strong", { text: C.nameOf(catalogs.materia, h.materiaId) }),
                                    el("small", { text: `${C.nameOf(catalogs.aula, h.aulaId)} · ${C.nameOf(users_, h.docenteId)}` })
                                ]
                            } : {};
                        }
                    })
                }),
                UI.card({
                    eyebrow: "PRÓXIMAS FECHAS",
                    title: "Calendario personal",
                    description: "Entregas de tareas, fechas oficiales del ciclo y tus tutorías.",
                    body: UI.table({
                        rows: agenda,
                        empty: "No tienes fechas próximas.",
                        columns: [
                            { label: "Fecha", render: (a) => UI.date(a.fecha) },
                            { label: "Tipo", render: (a) => UI.badge(...a.tipo) },
                            { label: "Actividad", render: (a) => el("div", { class: "ui-cell-main" }, [el("strong", { text: a.titulo }), el("small", { text: a.detalle })]) }
                        ]
                    })
                })
            );

        }
    });


    /* ========================================================
       3. TAREAS Y PROYECTOS
       ======================================================== */

    add({
        id: "tareas",
        label: "Tareas y proyectos",
        icon: "book",

        render: async (container, ctx) => {

            const { catalogs, grupoId } = await getContext(ctx);

            const users_ = C.userMap(await ctx.getUsers());

            const today = UI.todayKey();

            // --- Actividades

            async function renderActividades(holder) {

                const [actividades, entregas] = await Promise.all([
                    grupoId ? ctx.data.getByIndex("actividades", "grupoId", grupoId) : [],
                    ctx.data.getByIndex("entregas", "alumnoId", ctx.user.id)
                ]);

                actividades.sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite));

                const byAct = new Map(entregas.map((e) => [e.actividadId, e]));

                async function entregar(actividad) {

                    const previous = byAct.get(actividad.id);

                    const saved = await UI.form({
                        eyebrow: "ENTREGA",
                        title: actividad.titulo,
                        intro: `Fecha límite: ${UI.date(actividad.fechaLimite)}. Tamaño máximo: 5 MB.` +
                            (previous ? ` Ya entregaste «${previous.archivoNombre}»; la nueva entrega la reemplaza.` : ""),
                        fields: [
                            { name: "archivo", label: "Archivo", type: "file", required: true, full: true },
                            { name: "comentario", label: "Comentario para el docente", type: "textarea", full: true, rows: 2 }
                        ],
                        submitLabel: "Subir entrega",
                        onSubmit: async (data) => {

                            if (!data.archivo) throw new Error("Selecciona un archivo.");
                            if (data.archivo.size > MAX_FILE) throw new Error("El archivo supera los 5 MB.");

                            const record = {
                                ...(previous || {}),
                                actividadId: actividad.id,
                                alumnoId: ctx.user.id,
                                archivo: data.archivo,
                                archivoNombre: data.archivo.name,
                                archivoTipo: data.archivo.type,
                                archivoTamano: data.archivo.size,
                                comentario: data.comentario,
                                fecha: new Date().toISOString()
                            };

                            await ctx.data.put("entregas", record);

                            await ctx.data.notify(
                                users_.get(actividad.docenteId),
                                `Nueva entrega: ${actividad.titulo}`,
                                `${ctx.user.nombre} entregó «${data.archivo.name}».`,
                                "tarea"
                            );

                            await ctx.audit("entrega_registrada", { modulo: "Alumno", actividadId: actividad.id });

                        }
                    });

                    if (saved) {
                        ctx.toast("Entrega registrada.");
                        holder.dispatchEvent(new Event("reload"));
                    }

                }

                function detail(a) {
                    UI.show({
                        eyebrow: `${a.tipo.toUpperCase()} · ${C.nameOf(catalogs.materia, a.materiaId)}`,
                        title: a.titulo,
                        content: [
                            UI.details([
                                ["Docente", C.nameOf(users_, a.docenteId)],
                                ["Fecha límite", UI.date(a.fechaLimite)],
                                ["Valor", `${a.valor} pts`]
                            ]),
                            el("h3", { class: "ui-subtitle", text: "Instrucciones" }),
                            el("div", { class: "portal-detail-content", text: a.descripcion || "Sin instrucciones." }),
                            el("h3", { class: "ui-subtitle", text: "Rúbrica" }),
                            el("div", { class: "portal-detail-content", text: a.rubrica || "Sin rúbrica." })
                        ]
                    });
                }

                UI.fill(holder, 
                    !grupoId ? UI.notice("Sin grupo asignado: no hay actividades.", "warning") : null,
                    UI.table({
                        minWidth: 860,
                        rows: actividades,
                        empty: "Tus docentes aún no publican actividades.",
                        columns: [
                            { label: "Actividad", render: (a) => el("div", { class: "ui-cell-main" }, [el("strong", { text: a.titulo }), el("small", { text: `${a.tipo} · ${C.nameOf(catalogs.materia, a.materiaId)}` })]) },
                            { label: "Fecha límite", render: (a) => UI.date(a.fechaLimite) },
                            {
                                label: "Estado",
                                render: (a) => {
                                    const e = byAct.get(a.id);
                                    if (e) return UI.badge(e.fecha.slice(0, 10) > a.fechaLimite ? "Entregada tarde" : "Entregada", e.fecha.slice(0, 10) > a.fechaLimite ? "orange" : "green");
                                    return a.fechaLimite < today ? UI.badge("Vencida", "red") : UI.badge("Pendiente", "blue");
                                }
                            },
                            { label: "Archivo", render: (a) => byAct.get(a.id) ? byAct.get(a.id).archivoNombre : "—" },
                            {
                                label: "Acciones",
                                render: (a) => UI.actions(
                                    UI.smallButton("Ver", () => detail(a), "credentials"),
                                    UI.smallButton(byAct.get(a.id) ? "Reemplazar" : "Entregar", () => entregar(a), "enable")
                                )
                            }
                        ]
                    })
                );

            }

            // --- Calificaciones

            async function renderCalificaciones(holder) {

                const calificaciones = await ctx.data.getByIndex("calificaciones", "alumnoId", ctx.user.id);

                const actividades = await ctx.data.getAll("actividades");

                const label = (value) => {
                    if (String(value).startsWith("actividad:")) {
                        const act = actividades.find((a) => `actividad:${a.id}` === value);
                        return act ? act.titulo : "Actividad";
                    }
                    return value;
                };

                const materias = [...new Set(calificaciones.map((c) => c.materiaId))];

                const resumen = materias.map((materiaId) => {
                    const notas = calificaciones.filter((c) => c.materiaId === materiaId);
                    const parciales = notas.filter((c) => /^Parcial|^Final/.test(c.evaluacion));
                    const base = parciales.length ? parciales : notas;
                    return {
                        materiaId,
                        notas,
                        promedio: base.reduce((s, c) => s + c.calificacion, 0) / base.length
                    };
                });

                const general = resumen.length ? resumen.reduce((s, r) => s + r.promedio, 0) / resumen.length : 0;

                UI.fill(holder, 
                    el("div", { class: "ui-inline-stats" }, [
                        el("span", {}, ["Promedio general: ", el("strong", { text: resumen.length ? UI.number(general, 1) : "—" })]),
                        el("span", {}, ["Materias evaluadas: ", el("strong", { text: resumen.length })])
                    ]),
                    UI.table({
                        rows: calificaciones.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))),
                        empty: "Aún no tienes calificaciones registradas.",
                        columns: [
                            { label: "Materia", render: (c) => C.nameOf(catalogs.materia, c.materiaId) },
                            { label: "Evaluación", render: (c) => label(c.evaluacion) },
                            { label: "Calificación", render: (c) => UI.badge(UI.number(c.calificacion, 1), c.calificacion >= 6 ? "green" : "red") },
                            { label: "Comentario", render: (c) => c.comentario || "—" },
                            { label: "Docente", render: (c) => C.nameOf(users_, c.docenteId) },
                            { label: "Fecha", render: (c) => UI.date(c.fecha) }
                        ]
                    }),
                    resumen.length ? el("h3", { class: "ui-subtitle", text: "Promedio por materia" }) : null,
                    resumen.length ? UI.table({
                        rows: resumen,
                        columns: [
                            { label: "Materia", render: (r) => C.nameOf(catalogs.materia, r.materiaId) },
                            { label: "Evaluaciones", render: (r) => r.notas.length },
                            { label: "Promedio", render: (r) => UI.badge(UI.number(r.promedio, 1), r.promedio >= 6 ? "green" : "red") }
                        ]
                    }) : null
                );

            }

            // --- Proyectos

            async function renderProyectos(holder) {

                const proyectos = await ctx.data.getByIndex("proyectos", "alumnoId", ctx.user.id);

                async function edit(p) {
                    const saved = await UI.form({
                        eyebrow: "PROYECTOS ESCOLARES",
                        title: p ? "Editar proyecto" : "Nuevo proyecto",
                        values: p || { estado: "En planeación", avance: 0 },
                        wide: true,
                        fields: [
                            { name: "titulo", label: "Nombre del proyecto", required: true, full: true },
                            { name: "descripcion", label: "Descripción", type: "textarea", full: true },
                            { name: "materia", label: "Materia relacionada", type: "select", options: [{ value: "", label: "Ninguna" }, ...catalogs.materias.map((m) => ({ value: m.id, label: m.nombre }))] },
                            { name: "estado", label: "Estado", type: "select", options: ["En planeación", "En desarrollo", "En revisión", "Terminado"] },
                            { name: "integrantes", label: "Integrantes", full: true, placeholder: "Nombres separados por coma" },
                            { name: "avance", label: "Avance (%)", type: "number", min: 0, max: 100 },
                            { name: "fechaEntrega", label: "Fecha de entrega", type: "date" }
                        ],
                        onSubmit: async (data) => {
                            const record = { ...(p || {}), ...data, materia: data.materia ? Number(data.materia) : null, avance: data.avance ?? 0, alumnoId: ctx.user.id, actualizadoEn: new Date().toISOString() };
                            if (p) await ctx.data.put("proyectos", record);
                            else await ctx.data.add("proyectos", { ...record, creadoEn: record.actualizadoEn });
                        }
                    });
                    if (saved) { ctx.toast("Proyecto guardado."); holder.dispatchEvent(new Event("reload")); }
                }

                async function remove(p) {
                    if (!(await UI.confirm({ title: "Eliminar proyecto", message: `¿Eliminar «${p.titulo}»?`, confirmLabel: "Eliminar", danger: true }))) return;
                    await ctx.data.remove("proyectos", p.id);
                    ctx.toast("Proyecto eliminado.");
                    holder.dispatchEvent(new Event("reload"));
                }

                UI.fill(holder, 
                    el("div", { class: "ui-toolbar" }, UI.button("+ Nuevo proyecto", () => edit(null), "primary")),
                    proyectos.length
                        ? el("div", { class: "ui-card-grid" }, proyectos.map((p) => el("article", { class: "ui-mini-card" }, [
                            el("div", { class: "ui-mini-card-head" }, [el("strong", { text: p.titulo }), UI.badge(p.estado, p.estado === "Terminado" ? "green" : "blue")]),
                            el("p", { text: p.descripcion || "Sin descripción." }),
                            el("small", { text: `Integrantes: ${p.integrantes || "—"}` }),
                            p.materia ? el("small", { text: `Materia: ${C.nameOf(catalogs.materia, p.materia)}` }) : null,
                            p.fechaEntrega ? el("small", { text: `Entrega: ${UI.date(p.fechaEntrega)}` }) : null,
                            el("div", { class: "ui-progress-row" }, [UI.progress(p.avance, "blue"), el("small", { text: `${p.avance}%` })]),
                            UI.actions(UI.smallButton("Editar", () => edit(p), "edit"), UI.smallButton("Eliminar", () => remove(p), "delete"))
                        ])))
                        : UI.empty("Sin proyectos", "Registra tus proyectos escolares para darles seguimiento.", "◇")
                );

            }

            const wrap = (render) => async (holder) => {
                holder.addEventListener("reload", () => render(holder));
                await render(holder);
            };

            UI.mount(container, 
                UI.header({
                    eyebrow: "ESTUDIANTE",
                    title: "Tareas y proyectos",
                    description: "Sube tus entregas, consulta tus calificaciones y administra tus proyectos."
                }),
                UI.card({
                    body: UI.tabs([
                        { id: "actividades", label: "Tareas y actividades", render: wrap(renderActividades) },
                        { id: "calificaciones", label: "Calificaciones", render: wrap(renderCalificaciones) },
                        { id: "proyectos", label: "Mis proyectos", render: wrap(renderProyectos) }
                    ])
                })
            );

        }
    });


    /* ========================================================
       4. TUTORÍAS
       ======================================================== */

    add({
        id: "tutorias",
        label: "Tutorías",
        icon: "users",

        render: async (container, ctx) => {

            const users = await ctx.getUsers();

            const users_ = C.userMap(users);

            const [perfiles, disponibilidades, horarios, tutorias] = await Promise.all([
                ctx.data.getAll("perfiles"),
                ctx.data.getAll("disponibilidad"),
                ctx.data.getAll("horarios"),
                ctx.data.getAll("tutorias")
            ]);

            const perfilDe = new Map(perfiles.map((p) => [p.usuarioId, p]));

            const docentes = users.filter((u) => u.rol === "Docente" && u.activo === true)
                .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

            const companeros = users.filter((u) => u.rol === "Alumno" && u.activo === true && u.id !== ctx.user.id &&
                perfilDe.get(u.id) && perfilDe.get(u.id).ofreceTutoria);

            const STATES = {
                solicitada: ["Solicitada", "blue"],
                confirmada: ["Confirmada", "teal"],
                realizada: ["Realizada", "green"],
                rechazada: ["Rechazada", "gray"],
                cancelada: ["Cancelada", "gray"],
                no_asistio: ["No asistió", "red"]
            };

            // Bloques libres reales de un docente en una fecha.

            function freeBlocks(docenteId) {
                const disp = disponibilidades.find((d) => d.docenteId === docenteId);
                const set = new Set(disp ? disp.bloques : []);
                horarios.filter((h) => h.docenteId === docenteId).forEach((h) => set.delete(UI.blockKey(h.dia, h.hora)));
                return set;
            }

            function isBooked(tutorId, fecha, hora) {
                return tutorias.some((t) => t.tutorId === tutorId && t.fecha === fecha &&
                    Number(String(t.hora).slice(0, 2)) === hora && ["solicitada", "confirmada"].includes(t.estado));
            }

            async function solicitar(tutor, fecha, hora, rol) {

                const saved = await UI.form({
                    eyebrow: "SOLICITAR ASESORÍA",
                    title: `${tutor.nombre}`,
                    intro: `${UI.date(fecha)} · ${UI.hourLabel(hora)}`,
                    fields: [{ name: "tema", label: "Tema o materia", required: true, full: true, maxlength: 150 }],
                    submitLabel: "Enviar solicitud",
                    onSubmit: async (data) => {
                        const current = await ctx.data.getAll("tutorias");
                        if (current.some((t) => t.tutorId === tutor.id && t.fecha === fecha &&
                            Number(String(t.hora).slice(0, 2)) === hora && ["solicitada", "confirmada"].includes(t.estado))) {
                            throw new Error("Ese horario acaba de ser apartado. Elige otro.");
                        }
                        await ctx.data.add("tutorias", {
                            alumnoId: ctx.user.id,
                            tutorId: tutor.id,
                            tutorRol: rol,
                            fecha,
                            hora: `${String(hora).padStart(2, "0")}:00`,
                            tema: data.tema,
                            estado: "solicitada",
                            validada: false,
                            horas: 1,
                            creadoEn: new Date().toISOString()
                        });
                        await ctx.data.notify(tutor, `Solicitud de asesoría: ${data.tema}`,
                            `${ctx.user.nombre} solicita una asesoría el ${UI.date(fecha)} a las ${String(hora).padStart(2, "0")}:00.`, "tutoria");
                    }
                });

                if (saved) {
                    ctx.toast("Solicitud enviada. Recibirás un correo cuando se confirme.");
                    ctx.rerender();
                }

            }

            // --- Con docentes: cuadrícula de horas libres

            async function renderDocentes(holder) {

                let docenteId = docentes.length ? docentes[0].id : null;
                let week = 0;

                const gridHolder = el("div");

                function draw() {

                    if (!docenteId) {
                        UI.fill(gridHolder, UI.empty("Sin docentes", "No hay docentes activos registrados.", "○"));
                        return;
                    }

                    const docente = users_.get(docenteId);
                    const free = freeBlocks(docenteId);
                    const monday = addDays(C.weekStart(), week * 7);
                    const now = new Date();

                    UI.fill(gridHolder, 
                        free.size ? null : UI.notice("Este docente aún no registra horas libres.", "warning"),
                        UI.legend([["is-available", "Libre (haz clic para agendar)"], ["is-busy", "Apartada"]]),
                        UI.weekGrid({
                            cell: (dia, hora) => {
                                if (!free.has(UI.blockKey(dia, hora))) return {};
                                const date = addDays(monday, dia - 1);
                                const fecha = UI.todayKey(date);
                                const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hora);
                                if (start <= now) return { className: "is-past" };
                                if (isBooked(docenteId, fecha, hora)) return { className: "is-busy", content: "Apartada" };
                                return {
                                    className: "is-available",
                                    content: "Libre",
                                    title: `Agendar ${UI.date(fecha)} ${UI.hourLabel(hora)}`,
                                    onclick: () => solicitar(docente, fecha, hora, "Docente")
                                };
                            }
                        })
                    );

                }

                UI.fill(holder, 
                    UI.filters([
                        { type: "select", label: "Docente", options: docentes.map((d) => ({ value: d.id, label: d.nombre })), onchange: (v) => { docenteId = Number(v); draw(); } },
                        { type: "select", label: "Semana", options: [{ value: 0, label: "Esta semana" }, { value: 1, label: "Próxima semana" }], onchange: (v) => { week = Number(v); draw(); } }
                    ]),
                    gridHolder
                );

                draw();

            }

            // --- Entre compañeros

            async function renderCompaneros(holder) {

                UI.fill(holder, 
                    UI.notice("Compañeros que ofrecen asesorías. Activa esta opción en «Mi perfil» para aparecer aquí.", "info"),
                    UI.table({
                        rows: companeros,
                        empty: "Por ahora ningún compañero ofrece asesorías.",
                        columns: [
                            { label: "Compañero", render: (u) => u.nombre },
                            { label: "Materias", render: (u) => perfilDe.get(u.id).materiasTutoria || "—" },
                            {
                                label: "Acción",
                                render: (u) => UI.smallButton("Solicitar", async () => {
                                    let fecha = UI.todayKey(addDays(new Date(), 1));
                                    let hora = 13;
                                    const ok = await UI.form({
                                        eyebrow: "ASESORÍA ENTRE COMPAÑEROS",
                                        title: u.nombre,
                                        fields: [
                                            { name: "fecha", label: "Fecha", type: "date", required: true },
                                            { name: "hora", label: "Hora", type: "select", options: UI.HOURS.map((h) => ({ value: h, label: UI.hourLabel(h) })) }
                                        ],
                                        values: { fecha, hora },
                                        submitLabel: "Continuar",
                                        onSubmit: async (d) => {
                                            if (d.fecha < UI.todayKey()) throw new Error("Elige una fecha futura.");
                                            fecha = d.fecha; hora = Number(d.hora);
                                        }
                                    });
                                    if (ok) solicitar(u, fecha, hora, "Alumno");
                                }, "enable")
                            }
                        ]
                    })
                );

            }

            // --- Mis solicitudes e impartidas

            function tutoriaTable(rows, asTutor) {

                return UI.table({
                    minWidth: 820,
                    rows: rows.sort((a, b) => `${b.fecha}${b.hora}`.localeCompare(`${a.fecha}${a.hora}`)),
                    empty: "Sin asesorías registradas.",
                    columns: [
                        { label: "Fecha", render: (t) => `${UI.date(t.fecha)} · ${t.hora}` },
                        { label: asTutor ? "Alumno" : "Asesor", render: (t) => C.nameOf(users_, asTutor ? t.alumnoId : t.tutorId) },
                        { label: "Tema", render: (t) => t.tema },
                        { label: "Estado", render: (t) => UI.badge(...(STATES[t.estado] || STATES.solicitada)) },
                        {
                            label: "Acciones",
                            render: (t) => {
                                const set = async (estado) => {
                                    await ctx.data.put("tutorias", { ...t, estado, validada: estado === "realizada", actualizadoEn: new Date().toISOString() });
                                    await ctx.data.notify(users_.get(asTutor ? t.alumnoId : t.tutorId), `Asesoría ${STATES[estado][0].toLowerCase()}: ${t.tema}`,
                                        `${ctx.user.nombre} actualizó la asesoría del ${UI.date(t.fecha)} (${t.hora}).`, "tutoria");
                                    ctx.toast("Asesoría actualizada.");
                                    ctx.rerender();
                                };
                                if (asTutor && t.estado === "solicitada") return UI.actions(UI.smallButton("Confirmar", () => set("confirmada"), "enable"), UI.smallButton("Rechazar", () => set("rechazada"), "delete"));
                                if (asTutor && t.estado === "confirmada") return UI.actions(UI.smallButton("Marcar realizada", () => set("realizada"), "enable"));
                                if (!asTutor && ["solicitada", "confirmada"].includes(t.estado)) return UI.actions(UI.smallButton("Cancelar", () => set("cancelada"), "delete"));
                                return "—";
                            }
                        }
                    ]
                });

            }

            const mine = tutorias.filter((t) => t.alumnoId === ctx.user.id);
            const asTutor = tutorias.filter((t) => t.tutorId === ctx.user.id);

            UI.mount(container, 
                UI.header({
                    eyebrow: "ESTUDIANTE",
                    title: "Tutorías",
                    description: "Busca docentes con horario libre o compañeros que ofrecen asesorías y agenda una sesión."
                }),
                UI.kpis([
                    { label: "Solicitudes activas", value: mine.filter((t) => ["solicitada", "confirmada"].includes(t.estado)).length, desc: "Pendientes o confirmadas", color: "icon-blue", icon: "clock" },
                    { label: "Asesorías tomadas", value: mine.filter((t) => t.estado === "realizada").length, desc: "Realizadas", color: "icon-green", icon: "check" },
                    { label: "Docentes", value: docentes.length, desc: "Disponibles para asesoría", color: "icon-teal", icon: "users" },
                    { label: "Asesorías que imparto", value: asTutor.length, desc: "Como tutor par", color: "icon-purple", icon: "star" }
                ]),
                UI.card({
                    body: UI.tabs([
                        { id: "docentes", label: "Con docentes", render: renderDocentes },
                        { id: "companeros", label: "Entre compañeros", render: renderCompaneros },
                        { id: "mias", label: "Mis solicitudes", count: mine.length, render: async (h) => UI.mount(h, tutoriaTable(mine, false)) },
                        { id: "imparto", label: "Asesorías que imparto", count: asTutor.length, render: async (h) => UI.mount(h, tutoriaTable(asTutor, true)) }
                    ])
                })
            );

        }
    });


    /* ========================================================
       5. SERVICIO SOCIAL Y TITULACIÓN
       ======================================================== */

    add({
        id: "servicio",
        label: "Servicio social",
        icon: "check",

        render: async (container, ctx) => {

            const [perfil, reportes] = await Promise.all([
                ctx.data.getPerfil(ctx.user.id),
                ctx.data.getByIndex("reportesServicio", "alumnoId", ctx.user.id)
            ]);

            reportes.sort((a, b) => b.mes.localeCompare(a.mes));

            const meta = Number(perfil.metaServicio) || 0;

            const aprobadas = reportes.filter((r) => r.estado === "aprobado").reduce((s, r) => s + r.horas, 0);

            const STATES = { pendiente: ["En revisión", "blue"], aprobado: ["Aprobado", "green"], rechazado: ["Rechazado", "red"] };

            async function enviar() {

                const saved = await UI.form({
                    eyebrow: "SERVICIO SOCIAL",
                    title: "Reporte mensual",
                    values: { mes: UI.todayKey().slice(0, 7) },
                    fields: [
                        { name: "mes", label: "Mes reportado", type: "month", required: true },
                        { name: "horas", label: "Horas realizadas", type: "number", min: 1, max: 200, required: true },
                        { name: "institucion", label: "Dependencia o institución", maxlength: 150 },
                        { name: "descripcion", label: "Actividades realizadas", type: "textarea", required: true, full: true, rows: 4 }
                    ],
                    submitLabel: "Enviar reporte",
                    onSubmit: async (data) => {
                        if (reportes.some((r) => r.mes === data.mes && r.estado !== "rechazado")) {
                            throw new Error("Ya enviaste el reporte de ese mes.");
                        }
                        await ctx.data.add("reportesServicio", {
                            ...data, alumnoId: ctx.user.id, estado: "pendiente", fecha: new Date().toISOString()
                        });
                        const vinculacion = (await ctx.getUsers()).filter((u) => u.rol === "Vinculación" && u.activo);
                        await ctx.data.notifyMany(vinculacion, `Reporte de servicio social: ${ctx.user.nombre}`,
                            `${ctx.user.nombre} envió su reporte de ${data.mes} (${data.horas} h) para validación.`, "servicio");
                    }
                });

                if (saved) {
                    ctx.toast("Reporte enviado a Vinculación.");
                    ctx.rerender();
                }

            }

            UI.mount(container, 
                UI.header({
                    eyebrow: "ESTUDIANTE",
                    title: "Servicio social y titulación",
                    description: "Envía tus reportes mensuales; Vinculación los valida y suma las horas a tu meta.",
                    actions: [UI.button("+ Enviar reporte mensual", enviar, "primary", { disabled: !meta })]
                }),
                !meta ? UI.notice("Vinculación aún no te asigna una meta de horas de servicio social.", "warning") : null,
                UI.kpis([
                    { label: "Meta", value: `${meta} h`, desc: "Asignada por Vinculación", color: "icon-purple", icon: "star" },
                    { label: "Horas aprobadas", value: `${aprobadas} h`, desc: meta ? `${UI.number(Math.min(100, aprobadas / meta * 100))}% de avance` : "—", color: "icon-green", icon: "check" },
                    { label: "En revisión", value: reportes.filter((r) => r.estado === "pendiente").length, desc: "Reportes por validar", color: "icon-blue", icon: "clock" },
                    { label: "Titulación", value: perfil.estatusTitulacion || "No iniciado", desc: "Estatus actual", color: "icon-orange", icon: "book" }
                ]),
                meta ? UI.card({ eyebrow: "AVANCE", title: `${aprobadas} de ${meta} horas`, body: UI.progress(aprobadas / meta * 100, aprobadas >= meta ? "green" : "blue") }) : null,
                UI.card({
                    eyebrow: "REPORTES",
                    title: "Historial de reportes mensuales",
                    body: UI.table({
                        rows: reportes,
                        empty: "Aún no envías reportes.",
                        columns: [
                            { label: "Mes", render: (r) => r.mes },
                            { label: "Horas", render: (r) => r.horas },
                            { label: "Actividades", render: (r) => r.descripcion },
                            { label: "Estado", render: (r) => UI.badge(...STATES[r.estado]) },
                            { label: "Observaciones", render: (r) => r.observaciones || "—" }
                        ]
                    })
                })
            );

        }
    });


    /* ========================================================
       6. TIENDA ESCOLAR (COMPRADOR)
       ======================================================== */

    add({
        id: "tienda",
        label: "Tienda escolar",
        icon: "store",
        group: "TIENDA ESCOLAR",

        render: async (container, ctx) => {

            const [tiendas, productos, saldo, pedidos, movimientos] = await Promise.all([
                ctx.data.getAll("tiendas"),
                ctx.data.getAll("productos"),
                ctx.data.getSaldo(ctx.user.id),
                ctx.data.getByIndex("pedidos", "compradorId", ctx.user.id),
                ctx.data.getByIndex("movimientosCartera", "usuarioId", ctx.user.id)
            ]);

            const activas = tiendas.filter((t) => t.estado === "activa" && t.alumnoId !== ctx.user.id);

            const productoById = new Map(productos.map((p) => [p.id, p]));

            // Limpiar del carrito productos que ya no existen.
            [...cart.items.keys()].forEach((id) => { if (!productoById.has(id)) cart.items.delete(id); });
            if (!cart.items.size) cart.tiendaId = null;

            const cartHolder = el("div");

            async function addToCart(producto) {

                if (cart.tiendaId && cart.tiendaId !== producto.tiendaId && cart.items.size) {
                    const ok = await UI.confirm({
                        title: "Cambiar de tienda",
                        message: "Tu carrito tiene productos de otra tienda. ¿Vaciarlo y agregar este producto?",
                        confirmLabel: "Vaciar y agregar"
                    });
                    if (!ok) return;
                    cart.items.clear();
                }

                cart.tiendaId = producto.tiendaId;

                const current = cart.items.get(producto.id) || 0;

                if (current + 1 > producto.stock) {
                    ctx.toast("No hay más existencias de ese producto.", "warning");
                    return;
                }

                cart.items.set(producto.id, current + 1);
                drawCart();
                ctx.toast(`«${producto.nombre}» agregado al carrito.`);

            }

            function drawCart() {

                const items = [...cart.items.entries()].map(([id, cantidad]) => ({ producto: productoById.get(id), cantidad }));

                const total = items.reduce((s, i) => s + i.producto.precio * i.cantidad, 0);

                const tienda = tiendas.find((t) => t.id === cart.tiendaId);

                if (!items.length) {
                    UI.fill(cartHolder, UI.empty("Carrito vacío", "Agrega productos de una tienda.", "🛒"));
                    return;
                }

                const qty = (i, delta) => {
                    const next = i.cantidad + delta;
                    if (next <= 0) cart.items.delete(i.producto.id);
                    else if (next <= i.producto.stock) cart.items.set(i.producto.id, next);
                    if (!cart.items.size) cart.tiendaId = null;
                    drawCart();
                };

                UI.fill(cartHolder, 
                    el("p", { class: "ui-muted", text: `Tienda: ${tienda ? tienda.nombre : "—"}` }),
                    el("div", { class: "ui-cart-list" }, items.map((i) => el("div", { class: "ui-cart-item" }, [
                        el("div", { class: "ui-cell-main" }, [el("strong", { text: i.producto.nombre }), el("small", { text: UI.money(i.producto.precio) })]),
                        el("div", { class: "ui-qty" }, [
                            el("button", { type: "button", class: "ui-qty-btn", "aria-label": "Quitar uno", onclick: () => qty(i, -1) }, "−"),
                            el("span", { text: i.cantidad }),
                            el("button", { type: "button", class: "ui-qty-btn", "aria-label": "Agregar uno", onclick: () => qty(i, 1) }, "+")
                        ]),
                        el("strong", { text: UI.money(i.producto.precio * i.cantidad) })
                    ]))),
                    el("div", { class: "ui-cart-total" }, [el("span", { text: "Total" }), el("strong", { text: UI.money(total) })]),
                    el("div", { class: "ui-cart-total" }, [el("span", { text: "Tu saldo" }), el("strong", { class: saldo < total ? "ui-text-danger" : "", text: UI.money(saldo) })]),
                    UI.button("Realizar pedido", () => checkout(total, tienda), "primary", { class: "ui-block-button", disabled: saldo < total }),
                    saldo < total ? UI.notice("Saldo insuficiente. Solicita una recarga a Administración.", "warning") : null
                );

            }

            async function checkout(total, tienda) {

                const saved = await UI.form({
                    eyebrow: "PEDIDO ANTICIPADO",
                    title: `Pagar ${UI.money(total)}`,
                    intro: `Pago electrónico simulado con tu cartera virtual. Horario de la tienda: ${tienda.horario || "no indicado"}.`,
                    values: { fecha: UI.todayKey(), hora: "13:00" },
                    fields: [
                        { name: "fecha", label: "Día de recolección", type: "date", required: true },
                        { name: "hora", label: "Hora de recolección", type: "time", required: true },
                        { name: "notas", label: "Notas para el vendedor", type: "textarea", full: true, rows: 2 }
                    ],
                    submitLabel: "Pagar con cartera virtual",
                    onSubmit: async (data) => {

                        const when = new Date(`${data.fecha}T${data.hora}`);
                        if (!(when > new Date())) throw new Error("La hora de recolección debe ser futura.");

                        const result = await ctx.data.crearPedido({
                            compradorId: ctx.user.id,
                            tiendaId: cart.tiendaId,
                            items: [...cart.items.entries()].map(([productoId, cantidad]) => ({ productoId, cantidad })),
                            horaRecoleccion: `${data.fecha}T${data.hora}`,
                            notas: data.notas
                        });

                        const users_ = C.userMap(await ctx.getUsers());

                        await ctx.data.notify(ctx.user, `Pedido #${result.pedidoId} confirmado`,
                            `Pagaste ${UI.money(result.total)} en ${result.tienda.nombre}.\nRecolección: ${UI.dateTime(`${data.fecha}T${data.hora}`)}.`, "pedido");

                        await ctx.data.notify(users_.get(result.tienda.alumnoId), `Nuevo pedido #${result.pedidoId}`,
                            `${ctx.user.nombre} hizo un pedido por ${UI.money(result.total)}.\nRecolección: ${UI.dateTime(`${data.fecha}T${data.hora}`)}.` +
                            (data.notas ? `\nNotas: ${data.notas}` : ""), "pedido");

                        await ctx.audit("pedido_creado", { modulo: "Tienda escolar", pedidoId: result.pedidoId, total: result.total });

                        cart.items.clear();
                        cart.tiendaId = null;

                    }
                });

                if (saved) {
                    ctx.toast("Pedido realizado. Revisa «Mis pedidos».");
                    ctx.rerender();
                }

            }

            const PEDIDO = {
                pagado: ["Pagado", "blue"], preparando: ["Preparando", "orange"], listo: ["Listo para recoger", "teal"],
                entregado: ["Entregado", "green"], cancelado: ["Cancelado", "gray"]
            };

            async function renderCatalogo(holder) {

                let search = "";
                const grid = el("div");

                function draw() {
                    const q = UI.normalize(search);
                    const shops = activas.map((t) => ({
                        tienda: t,
                        productos: productos.filter((p) => p.tiendaId === t.id && p.activo !== false &&
                            (!q || UI.normalize(`${p.nombre} ${p.descripcion} ${t.nombre}`).includes(q)))
                    })).filter((s) => s.productos.length || (!q && s.productos));

                    UI.fill(grid, ...(shops.length ? shops.map((s) => el("section", { class: "ui-shop" }, [
                        el("div", { class: "ui-shop-head" }, [
                            el("div", {}, [el("strong", { text: s.tienda.nombre }), el("small", { text: `${s.tienda.categoria || ""} · ${s.tienda.horario || "Horario no indicado"}` })]),
                            UI.badge("Aprobada", "green")
                        ]),
                        s.tienda.descripcion ? el("p", { class: "ui-muted", text: s.tienda.descripcion }) : null,
                        s.productos.length
                            ? el("div", { class: "ui-product-grid" }, s.productos.map((p) => el("article", { class: "ui-product" }, [
                                el("strong", { text: p.nombre }),
                                el("small", { text: p.descripcion || "" }),
                                el("div", { class: "ui-product-foot" }, [
                                    el("span", { class: "ui-price", text: UI.money(p.precio) }),
                                    p.stock > 0
                                        ? UI.smallButton("Agregar", () => addToCart(p), "enable")
                                        : UI.badge("Agotado", "gray")
                                ]),
                                el("small", { class: "ui-muted", text: `${p.stock} disponibles` })
                            ])))
                            : el("p", { class: "ui-muted", text: "Esta tienda aún no tiene productos." })
                    ])) : [UI.empty("Sin tiendas", "Aún no hay tiendas aprobadas por Administración.", "🛍")]));
                }

                UI.mount(holder, UI.filters([{ type: "search", label: "Buscar producto", placeholder: "Nombre o tienda...", onchange: (v) => { search = v; draw(); } }]), grid);
                draw();

            }

            async function renderPedidos(holder) {
                UI.mount(holder, UI.table({
                    minWidth: 820,
                    rows: pedidos.sort((a, b) => b.fecha.localeCompare(a.fecha)),
                    empty: "Aún no haces pedidos.",
                    columns: [
                        { label: "Pedido", render: (p) => el("div", { class: "ui-cell-main" }, [el("strong", { text: `#${p.id} · ${p.tiendaNombre}` }), el("small", { text: p.items.map((i) => `${i.cantidad}× ${i.nombre}`).join(", ") })]) },
                        { label: "Total", render: (p) => UI.money(p.total) },
                        { label: "Recolección", render: (p) => UI.dateTime(p.horaRecoleccion) },
                        { label: "Estado", render: (p) => UI.badge(...(PEDIDO[p.estado] || PEDIDO.pagado)) },
                        {
                            label: "Acciones",
                            render: (p) => p.estado === "pagado"
                                ? UI.smallButton("Cancelar", async () => {
                                    if (!(await UI.confirm({ title: "Cancelar pedido", message: `Se te reembolsarán ${UI.money(p.total)}.`, confirmLabel: "Cancelar pedido", danger: true }))) return;
                                    try {
                                        await ctx.data.cancelarPedido(p.id);
                                        const tienda = tiendas.find((t) => t.id === p.tiendaId);
                                        const users_ = C.userMap(await ctx.getUsers());
                                        await ctx.data.notify(users_.get(tienda.alumnoId), `Pedido #${p.id} cancelado`, `${ctx.user.nombre} canceló su pedido. Se reembolsaron ${UI.money(p.total)}.`, "pedido");
                                        ctx.toast("Pedido cancelado y reembolsado.");
                                        ctx.rerender();
                                    } catch (error) { ctx.toast(error.message, "error"); }
                                }, "delete")
                                : "—"
                        }
                    ]
                }));
            }

            async function renderCartera(holder) {
                UI.mount(holder, UI.table({
                    rows: movimientos.sort((a, b) => b.fecha.localeCompare(a.fecha)),
                    empty: "Sin movimientos.",
                    columns: [
                        { label: "Fecha", render: (m) => UI.dateTime(m.fecha) },
                        { label: "Concepto", render: (m) => el("div", { class: "ui-cell-main" }, [el("strong", { text: m.tipo.charAt(0).toUpperCase() + m.tipo.slice(1) }), el("small", { text: m.referencia })]) },
                        { label: "Monto", render: (m) => el("span", { class: m.monto < 0 ? "ui-text-danger" : "ui-text-success", text: UI.money(m.monto) }) },
                        { label: "Saldo", render: (m) => UI.money(m.saldoFinal) }
                    ]
                }));
            }

            drawCart();

            UI.mount(container, 
                UI.header({
                    eyebrow: "TIENDA ESCOLAR",
                    title: "Tienda escolar",
                    description: "Compra en las tiendas estudiantiles aprobadas, paga con tu cartera virtual y recoge a la hora que elijas."
                }),
                UI.notice("Entorno de prueba: el saldo es ficticio y lo recarga Administración.", "info"),
                el("div", { class: "ui-shop-layout" }, [
                    UI.card({
                        body: UI.tabs([
                            { id: "catalogo", label: "Catálogo", render: renderCatalogo },
                            { id: "pedidos", label: "Mis pedidos", count: pedidos.length, render: renderPedidos },
                            { id: "cartera", label: "Mi cartera", render: renderCartera }
                        ])
                    }),
                    UI.card({
                        eyebrow: `SALDO ${UI.money(saldo)}`,
                        title: "Carrito",
                        className: "ui-cart-card",
                        body: cartHolder
                    })
                ])
            );

        }
    });


    /* ========================================================
       7. MI TIENDA (EMPRENDEDOR)
       ======================================================== */

    add({
        id: "mitienda",
        label: "Mi tienda",
        icon: "money",
        group: "TIENDA ESCOLAR",

        render: async (container, ctx) => {

            const tiendas = await ctx.data.getByIndex("tiendas", "alumnoId", ctx.user.id);

            const tienda = tiendas.sort((a, b) => b.id - a.id)[0] || null;

            const STATES = {
                pendiente: ["Pendiente de aprobación", "orange"],
                activa: ["Activa", "green"],
                rechazada: ["Rechazada", "red"],
                suspendida: ["Suspendida", "gray"]
            };

            async function solicitud(existing) {

                const saved = await UI.form({
                    eyebrow: "MI TIENDA",
                    title: existing ? "Actualizar solicitud" : "Solicitar apertura de tienda",
                    intro: "Tu tienda no será pública hasta que Administración la apruebe.",
                    values: existing || { categoria: "Alimentos" },
                    fields: [
                        { name: "nombre", label: "Nombre de la tienda", required: true, full: true, maxlength: 80 },
                        { name: "descripcion", label: "¿Qué venderás?", type: "textarea", required: true, full: true },
                        { name: "categoria", label: "Categoría", type: "select", options: ["Alimentos", "Bebidas", "Papelería", "Artesanías", "Ropa y accesorios", "Servicios", "Otro"] },
                        { name: "horario", label: "Horario de entrega", placeholder: "Ej. Lun–Vie 10:00–14:00", maxlength: 80 }
                    ],
                    submitLabel: existing ? "Reenviar solicitud" : "Enviar solicitud",
                    onSubmit: async (data) => {
                        const record = { ...(existing || {}), ...data, alumnoId: ctx.user.id, estado: "pendiente", motivo: "", solicitadoEn: new Date().toISOString() };
                        if (existing) await ctx.data.put("tiendas", record);
                        else await ctx.data.add("tiendas", record);
                        const admins = (await ctx.getUsers()).filter((u) => u.rol === "Administración" && u.activo);
                        await ctx.data.notifyMany(admins, `Solicitud de tienda: ${data.nombre}`,
                            `${ctx.user.nombre} solicitó abrir la tienda «${data.nombre}».`, "tienda");
                        await ctx.audit("tienda_solicitada", { modulo: "Mi tienda", nombre: data.nombre });
                    }
                });

                if (saved) {
                    ctx.toast("Solicitud enviada a Administración.");
                    ctx.rerender();
                }

            }

            if (!tienda) {
                UI.mount(container, 
                    UI.header({ eyebrow: "EMPRENDEDOR", title: "Mi tienda", description: "Abre tu tienda estudiantil dentro de la plataforma." }),
                    UI.card({
                        eyebrow: "SIN TIENDA",
                        title: "¿Quieres vender en la tienda escolar?",
                        body: [
                            el("p", { class: "dashboard-card-description", text: "Envía tu solicitud. Administración revisará los detalles y, al aprobarla, tu tienda aparecerá en el catálogo." }),
                            UI.button("Solicitar apertura", () => solicitud(null), "primary")
                        ]
                    })
                );
                return;
            }

            const [productos, pedidos, saldo, users] = await Promise.all([
                ctx.data.getByIndex("productos", "tiendaId", tienda.id),
                ctx.data.getByIndex("pedidos", "tiendaId", tienda.id),
                ctx.data.getSaldo(ctx.user.id),
                ctx.getUsers()
            ]);

            const users_ = C.userMap(users);

            const header = UI.header({
                eyebrow: "EMPRENDEDOR",
                title: tienda.nombre,
                description: `${tienda.categoria || ""} · ${tienda.horario || "Horario no indicado"}`,
                actions: [UI.badge(...STATES[tienda.estado])]
            });

            if (tienda.estado !== "activa") {
                UI.mount(container, 
                    header,
                    tienda.estado === "pendiente" ? UI.notice("Tu solicitud está en revisión. Te llegará un correo cuando Administración la resuelva.", "info") : null,
                    tienda.estado === "rechazada" ? UI.notice(`Solicitud rechazada. Motivo: ${tienda.motivo || "no indicado"}. Puedes corregirla y reenviarla.`, "error") : null,
                    tienda.estado === "suspendida" ? UI.notice(`Tienda suspendida por Administración. ${tienda.motivo || ""}`, "warning") : null,
                    UI.card({
                        eyebrow: "SOLICITUD",
                        title: "Datos enviados",
                        body: [
                            UI.details([["Nombre", tienda.nombre], ["Descripción", tienda.descripcion], ["Categoría", tienda.categoria], ["Horario", tienda.horario || "—"], ["Enviada", UI.dateTime(tienda.solicitadoEn)]]),
                            tienda.estado === "suspendida" ? null : UI.button(tienda.estado === "rechazada" ? "Corregir y reenviar" : "Editar solicitud", () => solicitud(tienda), "secondary")
                        ]
                    })
                );
                return;
            }

            const PEDIDO = {
                pagado: ["Nuevo · pagado", "blue"], preparando: ["Preparando", "orange"], listo: ["Listo para recoger", "teal"],
                entregado: ["Entregado", "green"], cancelado: ["Cancelado", "gray"]
            };

            const NEXT = { pagado: "preparando", preparando: "listo", listo: "entregado" };

            async function editProducto(p) {
                const saved = await UI.form({
                    eyebrow: "INVENTARIO",
                    title: p ? "Editar producto" : "Nuevo producto",
                    values: p || { activo: true, stock: 10 },
                    fields: [
                        { name: "nombre", label: "Producto", required: true, full: true, maxlength: 80 },
                        { name: "descripcion", label: "Descripción", full: true, maxlength: 200 },
                        { name: "precio", label: "Precio (MXN)", type: "number", min: 0.5, max: 10000, step: 0.5, required: true },
                        { name: "stock", label: "Existencias", type: "number", min: 0, max: 9999, step: 1, required: true },
                        { name: "activo", label: "Visible en el catálogo", type: "checkbox", full: true }
                    ],
                    onSubmit: async (data) => {
                        const record = { ...(p || {}), ...data, precio: ctx.data.roundMoney(data.precio), stock: Math.floor(data.stock), tiendaId: tienda.id };
                        if (p) await ctx.data.put("productos", record);
                        else await ctx.data.add("productos", record);
                    }
                });
                if (saved) { ctx.toast("Producto guardado."); ctx.rerender(); }
            }

            async function setPedido(p, estado) {
                if (estado === "cancelado") {
                    if (!(await UI.confirm({ title: "Cancelar pedido", message: `Se reembolsarán ${UI.money(p.total)} al comprador.`, confirmLabel: "Cancelar pedido", danger: true }))) return;
                    try { await ctx.data.cancelarPedido(p.id); } catch (error) { ctx.toast(error.message, "error"); return; }
                } else {
                    await ctx.data.put("pedidos", { ...p, estado, actualizadoEn: new Date().toISOString() });
                }
                await ctx.data.notify(users_.get(p.compradorId), `Pedido #${p.id}: ${PEDIDO[estado][0]}`,
                    `Tu pedido en ${tienda.nombre} cambió a «${PEDIDO[estado][0]}».` + (estado === "listo" ? `\nRecógelo a las ${UI.dateTime(p.horaRecoleccion)}.` : ""), "pedido");
                ctx.toast("Pedido actualizado.");
                ctx.rerender();
            }

            const ventas = pedidos.filter((p) => p.estado !== "cancelado");

            UI.mount(container, 
                header,
                UI.kpis([
                    { label: "Ventas", value: UI.money(ventas.reduce((s, p) => s + p.total, 0)), desc: `${ventas.length} pedido(s)`, color: "icon-green", icon: "money" },
                    { label: "Pedidos por atender", value: pedidos.filter((p) => ["pagado", "preparando", "listo"].includes(p.estado)).length, desc: "Pagados, en preparación o listos", color: "icon-orange", icon: "alert" },
                    { label: "Productos", value: productos.length, desc: `${productos.filter((p) => p.stock === 0).length} agotado(s)`, color: "icon-blue", icon: "store" },
                    { label: "Saldo de la cartera", value: UI.money(saldo), desc: "Incluye tus ventas", color: "icon-purple", icon: "star" }
                ]),
                UI.card({
                    body: UI.tabs([
                        {
                            id: "pedidos", label: "Pedidos recibidos", count: pedidos.length,
                            render: async (h) => UI.mount(h, UI.table({
                                minWidth: 900,
                                rows: pedidos.sort((a, b) => b.fecha.localeCompare(a.fecha)),
                                empty: "Aún no recibes pedidos.",
                                columns: [
                                    { label: "Pedido", render: (p) => el("div", { class: "ui-cell-main" }, [el("strong", { text: `#${p.id} · ${C.nameOf(users_, p.compradorId)}` }), el("small", { text: p.items.map((i) => `${i.cantidad}× ${i.nombre}`).join(", ") })]) },
                                    { label: "Total", render: (p) => UI.money(p.total) },
                                    { label: "Recolección", render: (p) => UI.dateTime(p.horaRecoleccion) },
                                    { label: "Notas", render: (p) => p.notas || "—" },
                                    { label: "Estado", render: (p) => UI.badge(...PEDIDO[p.estado]) },
                                    {
                                        label: "Acciones",
                                        render: (p) => NEXT[p.estado]
                                            ? UI.actions(
                                                UI.smallButton(`Marcar «${PEDIDO[NEXT[p.estado]][0]}»`, () => setPedido(p, NEXT[p.estado]), "enable"),
                                                ["pagado", "preparando"].includes(p.estado) ? UI.smallButton("Cancelar", () => setPedido(p, "cancelado"), "delete") : null
                                            )
                                            : "—"
                                    }
                                ]
                            }))
                        },
                        {
                            id: "productos", label: "Productos e inventario", count: productos.length,
                            render: async (h) => UI.mount(h, 
                                el("div", { class: "ui-toolbar" }, UI.button("+ Nuevo producto", () => editProducto(null), "primary")),
                                UI.table({
                                    rows: productos,
                                    empty: "Agrega tu primer producto.",
                                    columns: [
                                        { label: "Producto", render: (p) => el("div", { class: "ui-cell-main" }, [el("strong", { text: p.nombre }), el("small", { text: p.descripcion || "" })]) },
                                        { label: "Precio", render: (p) => UI.money(p.precio) },
                                        { label: "Existencias", render: (p) => p.stock === 0 ? UI.badge("Agotado", "red") : String(p.stock) },
                                        { label: "Catálogo", render: (p) => p.activo === false ? UI.badge("Oculto", "gray") : UI.badge("Visible", "green") },
                                        {
                                            label: "Acciones",
                                            render: (p) => UI.actions(
                                                UI.smallButton("Editar", () => editProducto(p), "edit"),
                                                UI.smallButton("Eliminar", async () => {
                                                    if (!(await UI.confirm({ title: "Eliminar producto", message: `¿Eliminar «${p.nombre}»?`, confirmLabel: "Eliminar", danger: true }))) return;
                                                    await ctx.data.remove("productos", p.id);
                                                    ctx.toast("Producto eliminado.");
                                                    ctx.rerender();
                                                }, "delete")
                                            )
                                        }
                                    ]
                                })
                            )
                        },
                        {
                            id: "datos", label: "Datos de la tienda",
                            render: async (h) => UI.mount(h, 
                                UI.details([["Nombre", tienda.nombre], ["Descripción", tienda.descripcion], ["Categoría", tienda.categoria], ["Horario", tienda.horario || "—"], ["Aprobada", UI.dateTime(tienda.aprobadaEn)]]),
                                UI.button("Editar horario y descripción", async () => {
                                    const saved = await UI.form({
                                        eyebrow: "MI TIENDA", title: "Datos de la tienda", values: tienda,
                                        fields: [
                                            { name: "descripcion", label: "Descripción", type: "textarea", full: true },
                                            { name: "horario", label: "Horario de entrega", maxlength: 80, full: true }
                                        ],
                                        onSubmit: async (d) => { await ctx.data.put("tiendas", { ...tienda, ...d }); }
                                    });
                                    if (saved) { ctx.toast("Datos actualizados."); ctx.rerender(); }
                                })
                            )
                        }
                    ])
                })
            );

        }
    });


})();
