
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: vinculacion.js
   PORTAL DE VINCULACIÓN

   - Gestión de usuarios (alumnos y docentes)
   - Convocatorias y becas
   - Calendario escolar
   - Servicio social y titulación
   - Control de tutorías

   Cada sección se puede habilitar o bloquear desde
   Coordinación General (Gestión de administradores).
   ============================================================ */

(function () {

    "use strict";

    const UI = window.EscuelaUI;
    const C = window.EscuelaComun;
    const el = UI.el;

    window.EscuelaPortalSections = window.EscuelaPortalSections || [];

    const add = (section) => window.EscuelaPortalSections.push({
        roles: ["Vinculación"],
        group: "VINCULACIÓN",
        ...section
    });

    const TITULACION = [
        "No iniciado",
        "En trámite",
        "Documentación entregada",
        "Examen programado",
        "Titulado"
    ];


    /* ========================================================
       1. GESTIÓN DE USUARIOS
       ======================================================== */

    add({
        id: "usuarios",
        label: "Gestión de usuarios",
        icon: "users",
        permission: "usuarios",

        render: async (container, ctx) => {

            const [users, perfiles, catalogs] = await Promise.all([
                ctx.getUsers(true),
                ctx.data.getAll("perfiles"),
                C.loadCatalogs(ctx.data)
            ]);

            const perfilDe = new Map(perfiles.map((p) => [p.usuarioId, p]));

            const alumnos = users.filter((u) => u.rol === "Alumno").sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
            const docentes = users.filter((u) => u.rol === "Docente").sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

            const grupoOptions = [{ value: "", label: "Sin grupo" }, ...catalogs.grupos.map((g) => ({ value: g.id, label: g.nombre }))];

            async function save(rol, user) {

                const perfil = user ? (perfilDe.get(user.id) || {}) : {};

                const fields = [
                    { name: "nombre", label: "Nombre completo", required: true, full: true, maxlength: 120 },
                    { name: "correo", label: "Correo institucional", type: "email", required: true, maxlength: 254 },
                    { name: "codigo", label: rol === "Alumno" ? "Matrícula" : "Número de empleado", required: true, maxlength: 40 }
                ];

                if (rol === "Alumno") {
                    fields.push(
                        { name: "grupoId", label: "Grupo", type: "select", options: grupoOptions },
                        { name: "carrera", label: "Carrera", maxlength: 120 },
                        { name: "semestre", label: "Semestre", type: "number", min: 1, max: 14 },
                        { name: "metaServicio", label: "Meta de servicio social (h)", type: "number", min: 0, max: 2000 }
                    );
                } else {
                    fields.push({ name: "cuotaTutoria", label: "Cuota semanal de tutorías (h)", type: "number", min: 0, max: 40, required: true });
                }

                fields.push(
                    { name: "password", label: user ? "Nueva contraseña (opcional)" : "Contraseña", type: "password", required: !user, help: "Mínimo 12 caracteres." },
                    { name: "confirm", label: "Confirmar contraseña", type: "password", required: !user }
                );

                const values = user
                    ? { ...user, ...perfil }
                    : rol === "Alumno" ? { metaServicio: 480 } : { cuotaTutoria: 4 };

                const saved = await UI.form({
                    eyebrow: "GESTIÓN DE USUARIOS",
                    title: user ? `Editar ${rol.toLowerCase()}` : `Alta de ${rol.toLowerCase()}`,
                    wide: true,
                    values,
                    fields,
                    onSubmit: async (data) => {

                        const nombre = data.nombre.replace(/\s+/g, " ");
                        const correo = data.correo.toLowerCase();
                        const codigo = data.codigo.toUpperCase();

                        if (nombre.length < 3) throw new Error("Introduce un nombre válido.");

                        const all = await ctx.getUsers(true);

                        if (all.some((u) => u.correo === correo && (!user || u.id !== user.id))) {
                            throw new Error("Ese correo ya está registrado.");
                        }

                        if (all.some((u) => String(u.codigo || "").toUpperCase() === codigo && (!user || u.id !== user.id))) {
                            throw new Error("Ese identificador ya está registrado.");
                        }

                        if (data.password || !user) {
                            if (data.password !== data.confirm) throw new Error("Las contraseñas no coinciden.");
                            ctx.auth.validatePassword(data.password);
                        }

                        const credentials = data.password
                            ? await ctx.auth.createPasswordCredentials(data.password)
                            : {};

                        const now = new Date().toISOString();

                        let record;

                        if (user) {
                            const current = await ctx.db.usuarios.getById(user.id);
                            record = { ...current, nombre, correo, codigo, ...credentials, actualizadoEn: now };
                            await ctx.db.usuarios.update(record);
                        } else {
                            record = { nombre, correo, codigo, rol, activo: true, creadoEn: now, actualizadoEn: now, ...credentials };
                            record.id = await ctx.db.usuarios.add(record);
                        }

                        const perfilData = rol === "Alumno"
                            ? {
                                grupoId: data.grupoId ? Number(data.grupoId) : null,
                                carrera: data.carrera,
                                semestre: data.semestre,
                                metaServicio: data.metaServicio ?? 0
                            }
                            : { cuotaTutoria: data.cuotaTutoria ?? 0 };

                        await ctx.data.savePerfil(record.id, perfilData);

                        await ctx.audit(user ? "usuario_actualizado" : "usuario_creado", {
                            modulo: "Gestión de usuarios", cuenta: correo, rolCuenta: rol
                        });

                        if (data.password) {
                            await ctx.audit(user ? "contrasena_restablecida" : "contrasena_asignada", { modulo: "Gestión de usuarios", cuenta: correo });
                        }

                        if (!user) {
                            await ctx.data.notify(record, "Bienvenido a Escuela Digital",
                                `Hola ${nombre}, tu cuenta de ${rol} fue creada.\nUsuario: ${correo}\nTu contraseña te la entregará Vinculación de forma personal.`, "cuenta");
                        }

                    }
                });

                if (saved) {
                    ctx.toast(user ? "Usuario actualizado." : "Usuario registrado.");
                    ctx.rerender();
                }

            }

            async function toggle(user) {

                const activo = user.activo !== true;

                if (!(await UI.confirm({
                    title: activo ? "Activar cuenta" : "Desactivar cuenta",
                    message: `${activo ? "Activar" : "Desactivar"} la cuenta de ${user.nombre}?`,
                    detail: activo ? null : "No podrá iniciar sesión hasta que se reactive.",
                    confirmLabel: activo ? "Activar" : "Desactivar",
                    danger: !activo
                }))) return;

                const current = await ctx.db.usuarios.getById(user.id);
                await ctx.db.usuarios.update({ ...current, activo, actualizadoEn: new Date().toISOString() });
                await ctx.audit(activo ? "usuario_activado" : "usuario_desactivado", { modulo: "Gestión de usuarios", cuenta: user.correo });
                ctx.toast(activo ? "Cuenta activada." : "Cuenta desactivada.");
                ctx.rerender();

            }

            function tableFor(rol, list) {

                let search = "";
                const holder = el("div");

                function draw() {
                    const q = UI.normalize(search);
                    const rows = list.filter((u) => !q || UI.normalize(`${u.nombre} ${u.correo} ${u.codigo}`).includes(q));
                    UI.fill(holder, UI.table({
                        minWidth: 900,
                        rows,
                        empty: `Aún no hay ${rol === "Alumno" ? "alumnos" : "docentes"} registrados.`,
                        columns: [
                            { label: "Usuario", render: (u) => el("div", { class: "user-cell" }, [el("div", { class: "table-avatar", text: UI.initials(u.nombre) }), el("div", { class: "ui-cell-main" }, [el("strong", { text: u.nombre }), el("small", { text: u.correo })])]) },
                            { label: rol === "Alumno" ? "Matrícula" : "No. empleado", render: (u) => u.codigo || "—" },
                            rol === "Alumno"
                                ? { label: "Grupo · carrera", render: (u) => { const p = perfilDe.get(u.id) || {}; return `${C.nameOf(catalogs.grupo, p.grupoId, "Sin grupo")}${p.carrera ? " · " + p.carrera : ""}`; } }
                                : { label: "Cuota de tutorías", render: (u) => `${(perfilDe.get(u.id) || {}).cuotaTutoria || 0} h/semana` },
                            { label: "Estado", render: (u) => u.activo ? UI.badge("Activo", "green") : UI.badge("Inactivo", "gray") },
                            { label: "Credenciales", render: (u) => u.passwordHash ? UI.badge("Configuradas", "blue") : UI.badge("Pendientes", "orange") },
                            {
                                label: "Acciones",
                                render: (u) => UI.actions(
                                    UI.smallButton("Editar", () => save(rol, u), "edit"),
                                    UI.smallButton(u.activo ? "Desactivar" : "Activar", () => toggle(u), u.activo ? "disable" : "enable")
                                )
                            }
                        ]
                    }));
                }

                draw();

                return async (container_) => {
                    UI.mount(container_, 
                        el("div", { class: "ui-toolbar" }, [
                            UI.filters([{ type: "search", label: "Buscar", placeholder: "Nombre, correo o identificador...", onchange: (v) => { search = v; draw(); } }]),
                            UI.button(`+ Alta de ${rol.toLowerCase()}`, () => save(rol, null), "primary")
                        ]),
                        holder
                    );
                };

            }

            UI.mount(container, 
                UI.header({
                    eyebrow: "VINCULACIÓN",
                    title: "Gestión de usuarios",
                    description: "Alta y edición de alumnos (matrícula, grupo y meta de servicio social) y docentes (cuota de tutorías)."
                }),
                UI.kpis([
                    { label: "Alumnos", value: alumnos.length, desc: `${alumnos.filter((u) => u.activo).length} activos`, color: "icon-blue", icon: "users" },
                    { label: "Docentes", value: docentes.length, desc: `${docentes.filter((u) => u.activo).length} activos`, color: "icon-teal", icon: "book" },
                    { label: "Alumnos sin grupo", value: alumnos.filter((u) => !(perfilDe.get(u.id) || {}).grupoId).length, desc: "Por asignar", color: "icon-orange", icon: "alert" },
                    { label: "Grupos", value: catalogs.grupos.length, desc: "Registrados por Administración", color: "icon-purple", icon: "star" }
                ]),
                !catalogs.grupos.length ? UI.notice("Administración aún no registra grupos (Generador de horarios → Catálogos).", "warning") : null,
                UI.card({
                    body: UI.tabs([
                        { id: "alumnos", label: "Alumnos", count: alumnos.length, render: tableFor("Alumno", alumnos) },
                        { id: "docentes", label: "Docentes", count: docentes.length, render: tableFor("Docente", docentes) }
                    ])
                })
            );

        }
    });


    /* ========================================================
       2. CONVOCATORIAS Y BECAS
       ======================================================== */

    add({
        id: "convocatorias",
        label: "Convocatorias y becas",
        icon: "star",
        permission: "convocatorias",

        render: (container, ctx) => C.avisosManager(container, ctx, {
            eyebrow: "VINCULACIÓN",
            title: "Convocatorias y becas",
            description: "Publica, edita y cierra becas, programas externos y eventos institucionales.",
            categories: ["Becas", "Convocatorias", "Servicio social", "Prácticas profesionales", "Titulación", "Eventos"],
            notifyType: "convocatoria",
            moduleName: "Convocatorias y becas"
        })
    });


    /* ========================================================
       3. CALENDARIO ESCOLAR
       ======================================================== */

    add({
        id: "calendario",
        label: "Calendario escolar",
        icon: "calendar",
        permission: "calendario",

        render: (container, ctx) => C.eventosManager(container, ctx, {
            eyebrow: "VINCULACIÓN",
            title: "Calendario escolar",
            description: "Agenda oficial del ciclo: exámenes, entregas, días inhábiles y actividades.",
            categories: ["Examen", "Entrega", "Día inhábil", "Inicio de clases", "Fin de clases", "Académico", "Institucional"],
            moduleName: "Calendario escolar"
        })
    });


    /* ========================================================
       4. SERVICIO SOCIAL Y TITULACIÓN
       ======================================================== */

    add({
        id: "servicio",
        label: "Servicio social y titulación",
        icon: "check",
        permission: "servicio",

        render: async (container, ctx) => {

            const [users, perfiles, reportes, catalogs] = await Promise.all([
                ctx.getUsers(),
                ctx.data.getAll("perfiles"),
                ctx.data.getAll("reportesServicio"),
                C.loadCatalogs(ctx.data)
            ]);

            const users_ = C.userMap(users);

            const perfilDe = new Map(perfiles.map((p) => [p.usuarioId, p]));

            const alumnos = users.filter((u) => u.rol === "Alumno" && u.activo)
                .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

            const horasDe = (id) => reportes.filter((r) => r.alumnoId === id && r.estado === "aprobado").reduce((s, r) => s + r.horas, 0);

            const pendientes = reportes.filter((r) => r.estado === "pendiente").sort((a, b) => a.fecha.localeCompare(b.fecha));

            async function meta(alumno) {
                const perfil = perfilDe.get(alumno.id) || {};
                const saved = await UI.form({
                    eyebrow: "SERVICIO SOCIAL", title: alumno.nombre,
                    values: { metaServicio: perfil.metaServicio || 480 },
                    fields: [{ name: "metaServicio", label: "Meta de horas", type: "number", min: 0, max: 2000, required: true }],
                    onSubmit: async (d) => {
                        await ctx.data.savePerfil(alumno.id, { metaServicio: d.metaServicio });
                        await ctx.data.notify(alumno, "Meta de servicio social asignada", `Tu meta de servicio social es de ${d.metaServicio} horas.`, "servicio");
                        await ctx.audit("meta_servicio_asignada", { modulo: "Servicio social", cuenta: alumno.correo, horas: d.metaServicio });
                    }
                });
                if (saved) { ctx.toast("Meta asignada."); ctx.rerender(); }
            }

            async function revisar(reporte, aprobar) {
                const alumno = users_.get(reporte.alumnoId);
                const saved = await UI.form({
                    eyebrow: "VALIDACIÓN DE REPORTE",
                    title: `${aprobar ? "Aprobar" : "Rechazar"} reporte de ${reporte.mes}`,
                    intro: `${alumno ? alumno.nombre : "Alumno"} · ${reporte.horas} h · ${reporte.descripcion}`,
                    fields: [{ name: "observaciones", label: "Observaciones", type: "textarea", full: true, required: !aprobar }],
                    submitLabel: aprobar ? "Aprobar" : "Rechazar",
                    onSubmit: async (d) => {
                        await ctx.data.put("reportesServicio", { ...reporte, estado: aprobar ? "aprobado" : "rechazado", observaciones: d.observaciones, revisadoPor: ctx.user.id, revisadoEn: new Date().toISOString() });
                        await ctx.data.notify(alumno, `Reporte de servicio social ${aprobar ? "aprobado" : "rechazado"}`,
                            `Tu reporte de ${reporte.mes} (${reporte.horas} h) fue ${aprobar ? "aprobado" : "rechazado"}.` + (d.observaciones ? `\nObservaciones: ${d.observaciones}` : ""), "servicio");
                        await ctx.audit(aprobar ? "reporte_servicio_aprobado" : "reporte_servicio_rechazado", { modulo: "Servicio social", reporteId: reporte.id });
                    }
                });
                if (saved) { ctx.toast("Reporte revisado."); ctx.rerender(); }
            }

            async function titulacion(alumno) {
                const perfil = perfilDe.get(alumno.id) || {};
                const saved = await UI.form({
                    eyebrow: "TITULACIÓN", title: alumno.nombre,
                    values: { estatusTitulacion: perfil.estatusTitulacion || "No iniciado", notaTitulacion: perfil.notaTitulacion || "" },
                    fields: [
                        { name: "estatusTitulacion", label: "Estatus", type: "select", options: TITULACION, full: true },
                        { name: "notaTitulacion", label: "Nota para el alumno", type: "textarea", full: true }
                    ],
                    onSubmit: async (d) => {
                        await ctx.data.savePerfil(alumno.id, d);
                        await ctx.data.notify(alumno, `Titulación: ${d.estatusTitulacion}`, `Tu estatus de titulación cambió a «${d.estatusTitulacion}».` + (d.notaTitulacion ? `\n${d.notaTitulacion}` : ""), "servicio");
                        await ctx.audit("titulacion_actualizada", { modulo: "Titulación", cuenta: alumno.correo, estatus: d.estatusTitulacion });
                    }
                });
                if (saved) { ctx.toast("Estatus actualizado."); ctx.rerender(); }
            }

            const conMeta = alumnos.filter((a) => (perfilDe.get(a.id) || {}).metaServicio);
            const avance = conMeta.length
                ? conMeta.reduce((s, a) => s + Math.min(100, horasDe(a.id) / perfilDe.get(a.id).metaServicio * 100), 0) / conMeta.length
                : 0;

            UI.mount(container, 
                UI.header({
                    eyebrow: "VINCULACIÓN",
                    title: "Servicio social y titulación",
                    description: "Asigna metas de horas, valida los reportes mensuales y da seguimiento a la titulación."
                }),
                UI.kpis([
                    { label: "Reportes por validar", value: pendientes.length, desc: "Enviados por alumnos", color: "icon-orange", icon: "alert" },
                    { label: "Avance promedio", value: `${UI.number(avance)}%`, desc: "Alumnos con meta asignada", color: "icon-green", icon: "check" },
                    { label: "Servicio liberado", value: conMeta.filter((a) => horasDe(a.id) >= perfilDe.get(a.id).metaServicio).length, desc: "Meta cumplida", color: "icon-blue", icon: "star" },
                    { label: "Titulados", value: alumnos.filter((a) => (perfilDe.get(a.id) || {}).estatusTitulacion === "Titulado").length, desc: `${alumnos.filter((a) => ["En trámite", "Documentación entregada", "Examen programado"].includes((perfilDe.get(a.id) || {}).estatusTitulacion)).length} en proceso`, color: "icon-purple", icon: "book" }
                ]),
                UI.card({
                    body: UI.tabs([
                        {
                            id: "pendientes", label: "Reportes por validar", count: pendientes.length,
                            render: async (h) => UI.mount(h, UI.table({
                                minWidth: 860,
                                rows: pendientes,
                                empty: "No hay reportes pendientes.",
                                columns: [
                                    { label: "Alumno", render: (r) => C.nameOf(users_, r.alumnoId) },
                                    { label: "Mes", render: (r) => r.mes },
                                    { label: "Horas", render: (r) => r.horas },
                                    { label: "Actividades", render: (r) => el("div", { class: "ui-cell-main" }, [el("span", { text: r.descripcion }), r.institucion ? el("small", { text: r.institucion }) : null]) },
                                    { label: "Enviado", render: (r) => UI.date(r.fecha) },
                                    { label: "Acciones", render: (r) => UI.actions(UI.smallButton("Aprobar", () => revisar(r, true), "enable"), UI.smallButton("Rechazar", () => revisar(r, false), "delete")) }
                                ]
                            }))
                        },
                        {
                            id: "avance", label: "Avance por alumno",
                            render: async (h) => UI.mount(h, UI.table({
                                minWidth: 860,
                                rows: alumnos,
                                empty: "No hay alumnos activos.",
                                columns: [
                                    { label: "Alumno", render: (a) => el("div", { class: "ui-cell-main" }, [el("strong", { text: a.nombre }), el("small", { text: `${a.codigo || ""} · ${C.nameOf(catalogs.grupo, (perfilDe.get(a.id) || {}).grupoId, "Sin grupo")}` })]) },
                                    { label: "Meta", render: (a) => `${(perfilDe.get(a.id) || {}).metaServicio || 0} h` },
                                    { label: "Aprobadas", render: (a) => `${horasDe(a.id)} h` },
                                    {
                                        label: "Avance",
                                        render: (a) => {
                                            const m = (perfilDe.get(a.id) || {}).metaServicio || 0;
                                            const pct = m ? horasDe(a.id) / m * 100 : 0;
                                            return el("div", { class: "ui-progress-row" }, [UI.progress(pct, pct >= 100 ? "green" : "blue"), el("small", { text: m ? `${UI.number(Math.min(100, pct))}%` : "Sin meta" })]);
                                        }
                                    },
                                    { label: "Acciones", render: (a) => UI.smallButton("Asignar meta", () => meta(a), "edit") }
                                ]
                            }))
                        },
                        {
                            id: "titulacion", label: "Titulación",
                            render: async (h) => UI.mount(h, UI.table({
                                minWidth: 760,
                                rows: alumnos,
                                empty: "No hay alumnos activos.",
                                columns: [
                                    { label: "Alumno", render: (a) => el("div", { class: "ui-cell-main" }, [el("strong", { text: a.nombre }), el("small", { text: a.codigo || "" })]) },
                                    { label: "Servicio social", render: (a) => { const m = (perfilDe.get(a.id) || {}).metaServicio || 0; return m && horasDe(a.id) >= m ? UI.badge("Liberado", "green") : UI.badge("En curso", "gray"); } },
                                    {
                                        label: "Estatus de titulación",
                                        render: (a) => {
                                            const s = (perfilDe.get(a.id) || {}).estatusTitulacion || "No iniciado";
                                            return UI.badge(s, s === "Titulado" ? "green" : s === "No iniciado" ? "gray" : "purple");
                                        }
                                    },
                                    { label: "Acciones", render: (a) => UI.smallButton("Actualizar estatus", () => titulacion(a), "edit") }
                                ]
                            }))
                        },
                        {
                            id: "historial", label: "Historial de reportes",
                            render: async (h) => UI.mount(h, UI.table({
                                rows: reportes.filter((r) => r.estado !== "pendiente").sort((a, b) => String(b.revisadoEn).localeCompare(String(a.revisadoEn))),
                                empty: "Sin reportes revisados.",
                                columns: [
                                    { label: "Alumno", render: (r) => C.nameOf(users_, r.alumnoId) },
                                    { label: "Mes", render: (r) => r.mes },
                                    { label: "Horas", render: (r) => r.horas },
                                    { label: "Resultado", render: (r) => r.estado === "aprobado" ? UI.badge("Aprobado", "green") : UI.badge("Rechazado", "red") },
                                    { label: "Observaciones", render: (r) => r.observaciones || "—" }
                                ]
                            }))
                        }
                    ])
                })
            );

        }
    });


    /* ========================================================
       5. CONTROL DE TUTORÍAS
       ======================================================== */

    add({
        id: "tutorias",
        label: "Control de tutorías",
        icon: "clock",
        permission: "tutorias",

        render: async (container, ctx) => {

            const [users, perfiles, tutorias] = await Promise.all([
                ctx.getUsers(),
                ctx.data.getAll("perfiles"),
                ctx.data.getAll("tutorias")
            ]);

            const perfilDe = new Map(perfiles.map((p) => [p.usuarioId, p]));

            const docentes = users.filter((u) => u.rol === "Docente" && u.activo)
                .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

            const stats = docentes.map((d) => {
                const own = tutorias.filter((t) => t.tutorId === d.id);
                const cuota = Number((perfilDe.get(d.id) || {}).cuotaTutoria) || 0;
                const semana = own.filter((t) => t.validada && C.isThisWeek(t.fecha)).reduce((s, t) => s + (Number(t.horas) || 1), 0);
                return {
                    docente: d,
                    cuota,
                    semana,
                    total: own.filter((t) => t.validada).reduce((s, t) => s + (Number(t.horas) || 1), 0),
                    pendientes: own.filter((t) => ["solicitada", "confirmada"].includes(t.estado)).length,
                    pct: cuota ? semana / cuota * 100 : 0
                };
            });

            async function cuota(docente) {
                const saved = await UI.form({
                    eyebrow: "CUOTA DE TUTORÍAS", title: docente.nombre,
                    values: { cuotaTutoria: (perfilDe.get(docente.id) || {}).cuotaTutoria || 4 },
                    fields: [{ name: "cuotaTutoria", label: "Horas obligatorias por semana", type: "number", min: 0, max: 40, required: true }],
                    onSubmit: async (d) => {
                        await ctx.data.savePerfil(docente.id, d);
                        await ctx.data.notify(docente, "Cuota de tutorías asignada", `Tu cuota obligatoria de tutorías es de ${d.cuotaTutoria} h por semana.`, "tutoria");
                        await ctx.audit("cuota_tutoria_asignada", { modulo: "Control de tutorías", cuenta: docente.correo, horas: d.cuotaTutoria });
                    }
                });
                if (saved) { ctx.toast("Cuota actualizada."); ctx.rerender(); }
            }

            const withCuota = stats.filter((s) => s.cuota);

            UI.mount(container, 
                UI.header({
                    eyebrow: "VINCULACIÓN",
                    title: "Control de tutorías",
                    description: "Monitorea el cumplimiento semanal de horas de tutoría de cada docente."
                }),
                UI.kpis([
                    { label: "Docentes con cuota", value: withCuota.length, desc: `de ${docentes.length} activos`, color: "icon-blue", icon: "users" },
                    { label: "Cumplen esta semana", value: withCuota.filter((s) => s.semana >= s.cuota).length, desc: "Cuota completa", color: "icon-green", icon: "check" },
                    { label: "Horas validadas", value: `${stats.reduce((s, x) => s + x.semana, 0)} h`, desc: "Semana actual", color: "icon-teal", icon: "clock" },
                    { label: "Tutorías pendientes", value: stats.reduce((s, x) => s + x.pendientes, 0), desc: "Solicitadas o confirmadas", color: "icon-orange", icon: "alert" }
                ]),
                UI.card({
                    eyebrow: "SEMANA ACTUAL",
                    title: "Cumplimiento por docente",
                    description: `Semana del ${UI.date(C.weekStart())}. Las horas se suman cuando el docente valida la asistencia.`,
                    body: UI.table({
                        minWidth: 860,
                        rows: stats,
                        empty: "No hay docentes activos.",
                        columns: [
                            { label: "Docente", render: (s) => el("div", { class: "ui-cell-main" }, [el("strong", { text: s.docente.nombre }), el("small", { text: s.docente.correo })]) },
                            { label: "Cuota semanal", render: (s) => `${s.cuota} h` },
                            { label: "Validadas", render: (s) => `${s.semana} h` },
                            {
                                label: "Cumplimiento",
                                render: (s) => s.cuota
                                    ? el("div", { class: "ui-progress-row" }, [UI.progress(s.pct, s.pct >= 100 ? "green" : s.pct >= 50 ? "orange" : "red"), el("small", { text: `${UI.number(Math.min(100, s.pct))}%` })])
                                    : UI.badge("Sin cuota", "gray")
                            },
                            { label: "Acumuladas", render: (s) => `${s.total} h` },
                            { label: "Acciones", render: (s) => UI.smallButton("Asignar cuota", () => cuota(s.docente), "edit") }
                        ]
                    })
                })
            );

        }
    });


})();
