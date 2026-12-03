
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: docente.js
   PORTAL DEL DOCENTE

   - Mi disponibilidad
   - Mi horario
   - Gestión de actividades (y descarga de entregas)
   - Calificaciones
   - Mis tutorías
   ============================================================ */

(function () {

    "use strict";

    const UI = window.EscuelaUI;
    const C = window.EscuelaComun;
    const el = UI.el;

    window.EscuelaPortalSections = window.EscuelaPortalSections || [];

    const add = (section) => window.EscuelaPortalSections.push({
        roles: ["Docente"],
        group: "DOCENCIA",
        ...section
    });


    /* ========================================================
       1. AUXILIARES
       ======================================================== */

    // Clases (materia + grupo) asignadas al docente.

    async function getClases(ctx, catalogs) {

        const horarios = await ctx.data.getByIndex("horarios", "docenteId", ctx.user.id);

        const map = new Map();

        horarios.forEach((h) => {
            const key = `${h.materiaId}-${h.grupoId}`;
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    materiaId: h.materiaId,
                    grupoId: h.grupoId,
                    label: `${C.nameOf(catalogs.materia, h.materiaId)} · ${C.nameOf(catalogs.grupo, h.grupoId)}`,
                    horas: 0
                });
            }
            map.get(key).horas++;
        });

        return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, "es"));

    }


    async function getAlumnosDeGrupo(ctx, grupoId) {

        const [perfiles, users] = await Promise.all([ctx.data.getAll("perfiles"), ctx.getUsers()]);

        const ids = new Set(perfiles.filter((p) => Number(p.grupoId) === Number(grupoId)).map((p) => p.usuarioId));

        return users
            .filter((u) => u.rol === "Alumno" && u.activo === true && ids.has(u.id))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

    }


    function claseOptions(clases, catalogs) {

        if (clases.length) {
            return clases.map((c) => ({ value: c.key, label: c.label }));
        }

        // Sin horario asignado: se permiten todas las combinaciones.

        const options = [];

        catalogs.materias.forEach((m) => {
            catalogs.grupos.forEach((g) => {
                options.push({ value: `${m.id}-${g.id}`, label: `${m.nombre} · ${g.nombre}` });
            });
        });

        return options;

    }


    function splitClase(key) {

        const [materiaId, grupoId] = String(key).split("-").map(Number);

        return { materiaId, grupoId };

    }


    /* ========================================================
       2. MI DISPONIBILIDAD
       ======================================================== */

    add({
        id: "disponibilidad",
        label: "Mi disponibilidad",
        icon: "clock",

        render: async (container, ctx) => {

            const [record, horarios] = await Promise.all([
                ctx.data.get("disponibilidad", ctx.user.id),
                ctx.data.getByIndex("horarios", "docenteId", ctx.user.id)
            ]);

            const selected = new Set(record ? record.bloques : []);

            const assigned = new Set(horarios.map((h) => UI.blockKey(h.dia, h.hora)));

            let dirty = false;

            const holder = el("div");

            const counter = el("strong");

            const saveButton = UI.button("Guardar disponibilidad", save, "primary");

            function draw() {

                counter.textContent = `${selected.size} h disponibles por semana`;

                UI.fill(holder, UI.weekGrid({
                    cell: (dia, hora) => {

                        const key = UI.blockKey(dia, hora);

                        const isAssigned = assigned.has(key);

                        return {
                            className: isAssigned ? "is-assigned" : selected.has(key) ? "is-available" : "",
                            content: isAssigned ? "Asignada" : selected.has(key) ? "Disponible" : "",
                            title: isAssigned
                                ? "Hora con clase asignada por Administración"
                                : `${UI.DAYS[dia - 1].label} ${UI.hourLabel(hora)}`,
                            onclick: isAssigned ? null : () => {
                                if (selected.has(key)) selected.delete(key); else selected.add(key);
                                dirty = true;
                                draw();
                            }
                        };

                    }
                }));

            }

            async function save() {

                await ctx.data.put("disponibilidad", {
                    docenteId: ctx.user.id,
                    bloques: [...selected, ...assigned].filter((v, i, a) => a.indexOf(v) === i),
                    actualizadoEn: new Date().toISOString()
                });

                dirty = false;

                await ctx.audit("disponibilidad_actualizada", { modulo: "Docente", horas: selected.size });

                ctx.toast("Disponibilidad guardada. Administración ya puede asignarte clases en esas horas.");

            }

            function setAll(value) {
                UI.DAYS.forEach((d) => UI.HOURS.forEach((h) => {
                    const key = UI.blockKey(d.id, h);
                    if (assigned.has(key)) return;
                    if (value) selected.add(key); else selected.delete(key);
                }));
                dirty = true;
                draw();
            }

            draw();

            window.addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); }, { once: true });

            UI.mount(container, 
                UI.header({
                    eyebrow: "DOCENCIA",
                    title: "Mi disponibilidad",
                    description: "Marca los bloques en los que puedes impartir clase. Administración solo verá estas horas al generar los horarios.",
                    actions: [UI.button("Limpiar todo", () => setAll(false)), saveButton]
                }),
                UI.card({
                    eyebrow: "CUADRÍCULA SEMANAL",
                    title: "Selecciona tus horas libres",
                    actions: [counter],
                    body: [
                        UI.legend([["is-available", "Disponible"], ["is-assigned", "Clase asignada"], ["", "No disponible"]]),
                        holder,
                        record
                            ? el("p", { class: "ui-muted", text: `Última actualización: ${UI.dateTime(record.actualizadoEn)}` })
                            : UI.notice("Aún no registras tu disponibilidad. Haz clic en los bloques y guarda los cambios.", "warning")
                    ]
                })
            );

        }
    });


    /* ========================================================
       3. MI HORARIO
       ======================================================== */

    add({
        id: "horario",
        label: "Mi horario",
        icon: "calendar",

        render: async (container, ctx) => {

            const catalogs = await C.loadCatalogs(ctx.data);

            const [horarios, tutorias, users] = await Promise.all([
                ctx.data.getByIndex("horarios", "docenteId", ctx.user.id),
                ctx.data.getByIndex("tutorias", "tutorId", ctx.user.id),
                ctx.getUsers()
            ]);

            const published = horarios.filter((h) => h.publicado);

            const byBlock = new Map(published.map((h) => [UI.blockKey(h.dia, h.hora), h]));

            const users_ = C.userMap(users);

            const weekTutorias = tutorias.filter((t) =>
                ["confirmada", "realizada"].includes(t.estado) && C.isThisWeek(t.fecha));

            const tutBlock = new Map(weekTutorias.map((t) => [UI.blockKey(C.weekdayOf(t.fecha), Number(String(t.hora).slice(0, 2))), t]));

            const clases = await getClases(ctx, catalogs);

            UI.mount(container, 
                UI.header({
                    eyebrow: "DOCENCIA",
                    title: "Mi horario",
                    description: "Materias, grupos, aulas y tutorías de la semana."
                }),
                UI.kpis([
                    { label: "Horas de clase", value: published.length, desc: "Por semana", color: "icon-blue", icon: "clock" },
                    { label: "Materias", value: new Set(published.map((h) => h.materiaId)).size, desc: "Asignadas", color: "icon-purple", icon: "book" },
                    { label: "Grupos", value: new Set(published.map((h) => h.grupoId)).size, desc: "Atendidos", color: "icon-teal", icon: "users" },
                    { label: "Tutorías esta semana", value: weekTutorias.length, desc: "Confirmadas o realizadas", color: "icon-green", icon: "check" }
                ]),
                horarios.length && !published.length
                    ? UI.notice("Administración está preparando tu horario; aún no se publica.", "warning")
                    : null,
                UI.card({
                    eyebrow: "SEMANA ACTUAL",
                    title: "Horario semanal",
                    body: [
                        UI.legend([["is-class", "Clase"], ["is-tutoring", "Tutoría"]]),
                        UI.weekGrid({
                            cell: (dia, hora) => {
                                const key = UI.blockKey(dia, hora);
                                const h = byBlock.get(key);
                                if (h) {
                                    return {
                                        className: "is-class",
                                        content: [
                                            el("strong", { text: C.nameOf(catalogs.materia, h.materiaId) }),
                                            el("small", { text: `${C.nameOf(catalogs.grupo, h.grupoId)} · ${C.nameOf(catalogs.aula, h.aulaId)}` })
                                        ]
                                    };
                                }
                                const t = tutBlock.get(key);
                                if (t) {
                                    return {
                                        className: "is-tutoring",
                                        content: [el("strong", { text: "Tutoría" }), el("small", { text: C.nameOf(users_, t.alumnoId) })]
                                    };
                                }
                                return {};
                            }
                        })
                    ]
                }),
                UI.card({
                    eyebrow: "CARGA ACADÉMICA",
                    title: "Clases asignadas",
                    body: UI.table({
                        rows: clases,
                        empty: "Sin clases asignadas.",
                        columns: [
                            { label: "Materia", render: (c) => C.nameOf(catalogs.materia, c.materiaId) },
                            { label: "Grupo", render: (c) => C.nameOf(catalogs.grupo, c.grupoId) },
                            { label: "Horas por semana", render: (c) => c.horas }
                        ]
                    })
                })
            );

        }
    });


    /* ========================================================
       4. GESTIÓN DE ACTIVIDADES
       ======================================================== */

    add({
        id: "actividades",
        label: "Actividades",
        icon: "book",

        render: async (container, ctx) => {

            const catalogs = await C.loadCatalogs(ctx.data);

            const clases = await getClases(ctx, catalogs);

            const [actividades, entregas, users] = await Promise.all([
                ctx.data.getByIndex("actividades", "docenteId", ctx.user.id),
                ctx.data.getAll("entregas"),
                ctx.getUsers()
            ]);

            const users_ = C.userMap(users);

            actividades.sort((a, b) => String(b.fechaLimite).localeCompare(String(a.fechaLimite)));

            const entregasDe = (id) => entregas.filter((e) => e.actividadId === id);

            async function edit(actividad) {

                const values = actividad
                    ? { ...actividad, clase: `${actividad.materiaId}-${actividad.grupoId}` }
                    : { tipo: "Tarea", valor: 10 };

                const saved = await UI.form({
                    eyebrow: "GESTIÓN DE ACTIVIDADES",
                    title: actividad ? "Editar actividad" : "Nueva actividad",
                    wide: true,
                    values,
                    intro: clases.length ? null : "Aún no tienes horario asignado: puedes elegir cualquier materia y grupo.",
                    fields: [
                        { name: "titulo", label: "Título", required: true, full: true, maxlength: 120 },
                        { name: "clase", label: "Materia y grupo", type: "select", required: true, options: claseOptions(clases, catalogs), full: true },
                        { name: "tipo", label: "Tipo", type: "select", options: ["Tarea", "Proyecto", "Práctica", "Investigación", "Examen"] },
                        { name: "fechaLimite", label: "Fecha límite", type: "date", required: true },
                        { name: "valor", label: "Valor (puntos)", type: "number", min: 0, max: 100, step: 0.5 },
                        { name: "descripcion", label: "Instrucciones", type: "textarea", full: true, rows: 4 },
                        { name: "rubrica", label: "Rúbrica de evaluación", type: "textarea", full: true, rows: 4, placeholder: "Ej. Contenido 40% · Presentación 20% · Entrega a tiempo 40%" }
                    ],
                    onSubmit: async (data) => {

                        if (!data.clase) {
                            throw new Error("Selecciona la materia y el grupo.");
                        }

                        const { materiaId, grupoId } = splitClase(data.clase);

                        const record = {
                            ...(actividad || {}),
                            titulo: data.titulo,
                            materiaId,
                            grupoId,
                            tipo: data.tipo,
                            fechaLimite: data.fechaLimite,
                            valor: data.valor ?? 0,
                            descripcion: data.descripcion,
                            rubrica: data.rubrica,
                            docenteId: ctx.user.id,
                            actualizadoEn: new Date().toISOString()
                        };

                        if (actividad) {
                            await ctx.data.put("actividades", record);
                        } else {
                            record.creadoEn = record.actualizadoEn;
                            record.id = await ctx.data.add("actividades", record);

                            // Correo automático: nueva tarea.
                            const alumnos = await getAlumnosDeGrupo(ctx, grupoId);
                            await ctx.data.notifyMany(
                                alumnos,
                                `Nueva ${record.tipo.toLowerCase()}: ${record.titulo}`,
                                `${ctx.user.nombre} publicó «${record.titulo}» en ${C.nameOf(catalogs.materia, materiaId)}.\n` +
                                `Fecha límite: ${UI.date(record.fechaLimite)}.\n\n${record.descripcion || ""}`,
                                "tarea"
                            );
                        }

                        await ctx.audit(actividad ? "actividad_actualizada" : "actividad_creada", {
                            modulo: "Docente", actividadId: record.id, titulo: record.titulo
                        });

                    }
                });

                if (saved) {
                    ctx.toast("Actividad guardada.");
                    ctx.rerender();
                }

            }

            async function remove(actividad) {

                const count = entregasDe(actividad.id).length;

                if (!(await UI.confirm({
                    title: "Eliminar actividad",
                    message: `¿Eliminar «${actividad.titulo}»?`,
                    detail: count ? `También se eliminarán ${count} entrega(s) de alumnos.` : null,
                    confirmLabel: "Eliminar",
                    danger: true
                }))) {
                    return;
                }

                for (const entrega of entregasDe(actividad.id)) {
                    await ctx.data.remove("entregas", entrega.id);
                }

                await ctx.data.remove("actividades", actividad.id);
                await ctx.audit("actividad_eliminada", { modulo: "Docente", actividadId: actividad.id });
                ctx.toast("Actividad eliminada.");
                ctx.rerender();

            }

            async function showEntregas(actividad) {

                const alumnos = await getAlumnosDeGrupo(ctx, actividad.grupoId);

                const lista = entregasDe(actividad.id);

                const byAlumno = new Map(lista.map((e) => [e.alumnoId, e]));

                const rows = alumnos.map((a) => ({ alumno: a, entrega: byAlumno.get(a.id) }));

                lista.filter((e) => !alumnos.some((a) => a.id === e.alumnoId))
                    .forEach((e) => rows.push({ alumno: users_.get(e.alumnoId) || { nombre: "Alumno", codigo: "" }, entrega: e }));

                await UI.show({
                    eyebrow: "ENTREGAS",
                    title: actividad.titulo,
                    wide: true,
                    content: [
                        el("p", { class: "ui-muted", text: `${lista.length} de ${alumnos.length} alumno(s) entregaron · Fecha límite ${UI.date(actividad.fechaLimite)}` }),
                        UI.table({
                            rows,
                            empty: "El grupo no tiene alumnos asignados.",
                            columns: [
                                { label: "Alumno", render: (r) => el("div", { class: "ui-cell-main" }, [el("strong", { text: r.alumno.nombre }), el("small", { text: r.alumno.codigo || "" })]) },
                                {
                                    label: "Estado",
                                    render: (r) => !r.entrega
                                        ? UI.badge("Sin entregar", "gray")
                                        : r.entrega.fecha.slice(0, 10) > actividad.fechaLimite
                                            ? UI.badge("Entregada tarde", "orange")
                                            : UI.badge("Entregada", "green")
                                },
                                { label: "Fecha", render: (r) => r.entrega ? UI.dateTime(r.entrega.fecha) : "—" },
                                { label: "Comentario", render: (r) => r.entrega ? (r.entrega.comentario || "—") : "—" },
                                {
                                    label: "Archivo",
                                    render: (r) => r.entrega && r.entrega.archivo
                                        ? UI.smallButton(`Descargar (${UI.fileSize(r.entrega.archivoTamano)})`, () => UI.download(r.entrega.archivo, r.entrega.archivoNombre), "credentials")
                                        : "—"
                                }
                            ]
                        })
                    ]
                });

            }

            const today = UI.todayKey();

            UI.mount(container, 
                UI.header({
                    eyebrow: "DOCENCIA",
                    title: "Gestión de actividades",
                    description: "Crea tareas y proyectos con fecha límite y rúbrica. Los alumnos del grupo reciben un correo automático.",
                    actions: [UI.button("+ Nueva actividad", () => edit(null), "primary")]
                }),
                UI.kpis([
                    { label: "Actividades", value: actividades.length, desc: "Registradas", color: "icon-blue", icon: "book" },
                    { label: "Abiertas", value: actividades.filter((a) => a.fechaLimite >= today).length, desc: "Con fecha límite vigente", color: "icon-teal", icon: "clock" },
                    { label: "Entregas recibidas", value: entregas.filter((e) => actividades.some((a) => a.id === e.actividadId)).length, desc: "Archivos de alumnos", color: "icon-green", icon: "check" },
                    { label: "Clases", value: clases.length, desc: "Materia y grupo", color: "icon-purple", icon: "users" }
                ]),
                UI.card({
                    eyebrow: "REGISTRO",
                    title: "Mis actividades",
                    body: UI.table({
                        minWidth: 900,
                        rows: actividades,
                        empty: "Aún no creas actividades.",
                        columns: [
                            { label: "Actividad", render: (a) => el("div", { class: "ui-cell-main" }, [el("strong", { text: a.titulo }), el("small", { text: `${a.tipo} · ${a.valor} pts` })]) },
                            { label: "Materia · grupo", render: (a) => `${C.nameOf(catalogs.materia, a.materiaId)} · ${C.nameOf(catalogs.grupo, a.grupoId)}` },
                            { label: "Fecha límite", render: (a) => el("div", {}, [UI.date(a.fechaLimite), " ", a.fechaLimite < today ? UI.badge("Cerrada", "gray") : UI.badge("Abierta", "green")]) },
                            { label: "Entregas", render: (a) => String(entregasDe(a.id).length) },
                            {
                                label: "Acciones",
                                render: (a) => UI.actions(
                                    UI.smallButton("Entregas", () => showEntregas(a), "credentials"),
                                    UI.smallButton("Editar", () => edit(a), "edit"),
                                    UI.smallButton("Eliminar", () => remove(a), "delete")
                                )
                            }
                        ]
                    })
                })
            );

        }
    });


    /* ========================================================
       5. CALIFICACIONES
       ======================================================== */

    add({
        id: "calificaciones",
        label: "Calificaciones",
        icon: "star",

        render: async (container, ctx) => {

            const catalogs = await C.loadCatalogs(ctx.data);

            const clases = await getClases(ctx, catalogs);

            const options = claseOptions(clases, catalogs);

            const actividades = await ctx.data.getByIndex("actividades", "docenteId", ctx.user.id);

            let clase = options.length ? options[0].value : "";
            let evaluacion = "Parcial 1";

            const holder = el("div");

            const evalSelectHolder = el("div");

            function evaluaciones() {
                const { materiaId, grupoId } = splitClase(clase);
                return [
                    "Parcial 1", "Parcial 2", "Parcial 3", "Final",
                    ...actividades
                        .filter((a) => a.materiaId === materiaId && a.grupoId === grupoId)
                        .map((a) => ({ value: `actividad:${a.id}`, label: `Actividad: ${a.titulo}` }))
                ];
            }

            async function draw() {

                UI.fill(evalSelectHolder, UI.filters([
                    {
                        type: "select", label: "Materia y grupo", options: options.length ? options : [{ value: "", label: "Sin clases" }],
                        value: clase, onchange: (v) => { clase = v; evaluacion = "Parcial 1"; draw(); }
                    },
                    {
                        type: "select", label: "Evaluación", options: evaluaciones(),
                        value: evaluacion, onchange: (v) => { evaluacion = v; draw(); }
                    }
                ]));

                if (!clase) {
                    UI.fill(holder, UI.empty("Sin materias", "Administración aún no registra materias ni grupos.", "★"));
                    return;
                }

                const { materiaId, grupoId } = splitClase(clase);

                const [alumnos, calificaciones] = await Promise.all([
                    getAlumnosDeGrupo(ctx, grupoId),
                    ctx.data.getAll("calificaciones")
                ]);

                const existing = new Map(calificaciones
                    .filter((c) => c.materiaId === materiaId && c.grupoId === grupoId && c.evaluacion === evaluacion)
                    .map((c) => [c.alumnoId, c]));

                const inputs = new Map();

                const rows = alumnos.map((alumno) => {
                    const current = existing.get(alumno.id);
                    const grade = el("input", { type: "number", min: "0", max: "10", step: "0.1", class: "ui-grade-input", value: current ? current.calificacion : "", "aria-label": `Calificación de ${alumno.nombre}` });
                    const note = el("input", { type: "text", maxlength: "200", class: "ui-inline-input", value: current ? current.comentario || "" : "", placeholder: "Comentario opcional", "aria-label": `Comentario para ${alumno.nombre}` });
                    inputs.set(alumno.id, { grade, note, current, alumno });
                    return { alumno, grade, note, current };
                });

                const graded = [...existing.values()].map((c) => c.calificacion);

                const average = graded.length ? graded.reduce((s, v) => s + v, 0) / graded.length : 0;

                async function save() {

                    let changed = 0;

                    for (const { grade, note, current, alumno } of inputs.values()) {

                        if (grade.value === "") continue;

                        const value = Number(grade.value);

                        if (!Number.isFinite(value) || value < 0 || value > 10) {
                            ctx.toast(`Calificación no válida para ${alumno.nombre} (0 a 10).`, "error");
                            grade.focus();
                            return;
                        }

                        if (current && current.calificacion === value && (current.comentario || "") === note.value.trim()) {
                            continue;
                        }

                        const record = {
                            ...(current || {}),
                            alumnoId: alumno.id,
                            docenteId: ctx.user.id,
                            materiaId,
                            grupoId,
                            evaluacion,
                            calificacion: Math.round(value * 10) / 10,
                            comentario: note.value.trim(),
                            fecha: new Date().toISOString()
                        };

                        await ctx.data.put("calificaciones", record);

                        // Correo automático: calificación.
                        await ctx.data.notify(
                            alumno,
                            `Calificación ${current ? "actualizada" : "registrada"}: ${C.nameOf(catalogs.materia, materiaId)}`,
                            `${evaluacionLabel(evaluacion)}: ${record.calificacion}` +
                            (record.comentario ? `\nComentario: ${record.comentario}` : "") +
                            `\n\nDocente: ${ctx.user.nombre}`,
                            "calificacion"
                        );

                        changed++;

                    }

                    await ctx.audit("calificaciones_capturadas", { modulo: "Docente", materiaId, grupoId, evaluacion, registros: changed });

                    ctx.toast(changed ? `${changed} calificación(es) guardada(s) y notificada(s).` : "No hubo cambios.");

                    if (changed) draw();

                }

                function evaluacionLabel(value) {
                    if (String(value).startsWith("actividad:")) {
                        const act = actividades.find((a) => `actividad:${a.id}` === value);
                        return act ? `Actividad «${act.titulo}»` : "Actividad";
                    }
                    return value;
                }

                UI.fill(holder, 
                    el("div", { class: "ui-inline-stats" }, [
                        el("span", {}, ["Alumnos: ", el("strong", { text: alumnos.length })]),
                        el("span", {}, ["Calificados: ", el("strong", { text: existing.size })]),
                        el("span", {}, ["Promedio: ", el("strong", { text: graded.length ? UI.number(average, 1) : "—" })])
                    ]),
                    UI.table({
                        rows,
                        empty: "El grupo no tiene alumnos asignados. Vinculación asigna el grupo al dar de alta al alumno.",
                        columns: [
                            { label: "Alumno", render: (r) => el("div", { class: "ui-cell-main" }, [el("strong", { text: r.alumno.nombre }), el("small", { text: r.alumno.codigo || "" })]) },
                            { label: "Calificación (0–10)", render: (r) => r.grade },
                            { label: "Comentario", render: (r) => r.note },
                            { label: "Última captura", render: (r) => r.current ? UI.dateTime(r.current.fecha) : "—" }
                        ]
                    }),
                    alumnos.length
                        ? el("div", { class: "form-actions ui-form-actions" }, UI.button("Guardar calificaciones", save, "primary"))
                        : null
                );

            }

            UI.mount(container, 
                UI.header({
                    eyebrow: "DOCENCIA",
                    title: "Calificaciones",
                    description: "Captura o actualiza notas por parcial o por actividad. Cada alumno recibe un correo automático."
                }),
                UI.card({
                    eyebrow: "CAPTURA",
                    title: "Registro de calificaciones",
                    body: [evalSelectHolder, holder]
                })
            );

            await draw();

        }
    });


    /* ========================================================
       6. MIS TUTORÍAS
       ======================================================== */

    add({
        id: "tutorias",
        label: "Mis tutorías",
        icon: "users",

        render: async (container, ctx) => {

            const [tutorias, perfil, users] = await Promise.all([
                ctx.data.getByIndex("tutorias", "tutorId", ctx.user.id),
                ctx.data.getPerfil(ctx.user.id),
                ctx.getUsers()
            ]);

            const users_ = C.userMap(users);

            tutorias.sort((a, b) => `${b.fecha}${b.hora}`.localeCompare(`${a.fecha}${a.hora}`));

            const cuota = Number(perfil.cuotaTutoria) || 0;

            const semana = tutorias.filter((t) => t.validada && C.isThisWeek(t.fecha))
                .reduce((s, t) => s + (Number(t.horas) || 1), 0);

            const total = tutorias.filter((t) => t.validada).reduce((s, t) => s + (Number(t.horas) || 1), 0);

            const today = UI.todayKey();

            const STATES = {
                solicitada: ["Solicitada", "blue"],
                confirmada: ["Confirmada", "teal"],
                realizada: ["Realizada", "green"],
                rechazada: ["Rechazada", "gray"],
                cancelada: ["Cancelada", "gray"],
                no_asistio: ["No asistió", "red"]
            };

            async function update(t, estado, extra = {}, mensaje) {

                const record = { ...t, ...extra, estado, actualizadoEn: new Date().toISOString() };

                await ctx.data.put("tutorias", record);

                await ctx.data.notify(
                    users_.get(t.alumnoId),
                    `Tutoría ${STATES[estado][0].toLowerCase()}: ${t.tema}`,
                    mensaje || `${ctx.user.nombre} marcó tu tutoría del ${UI.date(t.fecha)} a las ${t.hora} como «${STATES[estado][0]}».`,
                    "tutoria"
                );

                await ctx.audit(estado === "realizada" ? "tutoria_validada" : "tutoria_actualizada", {
                    modulo: "Docente", tutoriaId: t.id, estado
                });

                ctx.toast("Tutoría actualizada.");
                ctx.rerender();

            }

            UI.mount(container, 
                UI.header({
                    eyebrow: "DOCENCIA",
                    title: "Mis tutorías",
                    description: "Confirma las asesorías solicitadas y valida la asistencia para sumar horas a tu cuota obligatoria."
                }),
                UI.kpis([
                    { label: "Cuota semanal", value: `${cuota} h`, desc: "Asignada por Vinculación", color: "icon-purple", icon: "clock" },
                    { label: "Horas esta semana", value: `${semana} h`, desc: cuota ? `${UI.number(Math.min(100, semana / cuota * 100))}% de la cuota` : "Sin cuota asignada", color: "icon-green", icon: "check" },
                    { label: "Pendientes", value: tutorias.filter((t) => t.estado === "solicitada").length, desc: "Por confirmar", color: "icon-orange", icon: "alert" },
                    { label: "Horas acumuladas", value: `${total} h`, desc: "Tutorías validadas", color: "icon-blue", icon: "star" }
                ]),
                cuota ? UI.card({
                    eyebrow: "CUMPLIMIENTO",
                    title: `Avance de la semana: ${semana} de ${cuota} h`,
                    body: UI.progress(semana / cuota * 100, semana >= cuota ? "green" : "orange")
                }) : null,
                UI.card({
                    eyebrow: "AGENDA",
                    title: "Asesorías",
                    body: UI.table({
                        minWidth: 880,
                        rows: tutorias,
                        empty: "Aún no tienes asesorías solicitadas.",
                        columns: [
                            { label: "Fecha", render: (t) => el("div", { class: "ui-cell-main" }, [el("strong", { text: UI.date(t.fecha) }), el("small", { text: `${t.hora} h` })]) },
                            { label: "Alumno", render: (t) => C.nameOf(users_, t.alumnoId) },
                            { label: "Tema", render: (t) => t.tema },
                            { label: "Estado", render: (t) => UI.badge(...(STATES[t.estado] || STATES.solicitada)) },
                            {
                                label: "Acciones",
                                render: (t) => {
                                    if (t.estado === "solicitada") {
                                        return UI.actions(
                                            UI.smallButton("Confirmar", () => update(t, "confirmada"), "enable"),
                                            UI.smallButton("Rechazar", () => update(t, "rechazada"), "delete")
                                        );
                                    }
                                    if (t.estado === "confirmada") {
                                        const due = t.fecha <= today;
                                        return UI.actions(
                                            UI.smallButton("Validar asistencia", () => update(t, "realizada", { validada: true, horas: 1 },
                                                `Tu asistencia a la tutoría «${t.tema}» del ${UI.date(t.fecha)} fue validada por ${ctx.user.nombre}.`),
                                            "enable", { disabled: !due, title: due ? "" : "Disponible a partir de la fecha de la tutoría" }),
                                            UI.smallButton("No asistió", () => update(t, "no_asistio"), "disable", { disabled: !due })
                                        );
                                    }
                                    return "—";
                                }
                            }
                        ]
                    })
                })
            );

        }
    });


})();
