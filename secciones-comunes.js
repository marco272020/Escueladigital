
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: secciones-comunes.js
   SECCIONES Y COMPONENTES COMPARTIDOS DE LOS PORTALES

   - Mis notificaciones (correos simulados).
   - Mi perfil.
   - Gestor de avisos (Vinculación y Administración).
   - Gestor de eventos del calendario (Vinculación).
   - Catálogos y utilidades académicas.
   ============================================================ */

(function () {

    "use strict";

    const UI = window.EscuelaUI;

    const el = UI.el;

    const ROLES = ["Coordinador", "Vinculación", "Administración", "Docente", "Alumno"];

    const ROLE_LABELS = {
        Todos: "Toda la comunidad",
        Coordinador: "Coordinadores",
        Vinculación: "Vinculación",
        Administración: "Administración",
        Docente: "Docentes",
        Alumno: "Alumnos"
    };

    window.EscuelaPortalSections = window.EscuelaPortalSections || [];


    /* ========================================================
       1. UTILIDADES ACADÉMICAS
       ======================================================== */

    async function loadCatalogs(data) {

        const [materias, aulas, grupos] = await Promise.all([
            data.getAll("materias"),
            data.getAll("aulas"),
            data.getAll("grupos")
        ]);

        const byId = (list) => new Map(list.map((item) => [item.id, item]));

        const sortName = (a, b) => String(a.nombre).localeCompare(String(b.nombre), "es");

        return {
            materias: materias.sort(sortName),
            aulas: aulas.sort(sortName),
            grupos: grupos.sort(sortName),
            materia: byId(materias),
            aula: byId(aulas),
            grupo: byId(grupos)
        };

    }


    function userMap(users) {

        return new Map(users.map((user) => [user.id, user]));

    }


    function nameOf(map, id, fallback = "—") {

        const item = map.get(Number(id));

        return item ? item.nombre : fallback;

    }


    // Lunes de la semana de la fecha indicada (AAAA-MM-DD).

    function weekStart(base = new Date()) {

        const date = new Date(base.getFullYear(), base.getMonth(), base.getDate());

        const offset = (date.getDay() + 6) % 7;

        date.setDate(date.getDate() - offset);

        return date;

    }


    function isThisWeek(dateKey) {

        const start = weekStart();

        const end = new Date(start);

        end.setDate(end.getDate() + 7);

        const date = UI.parseDate(dateKey);

        return Boolean(date) && date >= start && date < end;

    }


    // Día de la semana (1 = lunes … 7 = domingo) de una fecha.

    function weekdayOf(dateKey) {

        const date = UI.parseDate(dateKey);

        return date ? ((date.getDay() + 6) % 7) + 1 : 0;

    }


    function audienceOptions() {

        return ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }));

    }


    function audienceLabel(list) {

        if (!Array.isArray(list) || !list.length || list.includes("Todos")) {
            return "Toda la comunidad";
        }

        return list.map((role) => ROLE_LABELS[role] || role).join(", ");

    }


    // Usuarios activos destinatarios de una lista de perfiles.

    async function usersForAudience(ctx, audience) {

        const users = (await ctx.getUsers()).filter((user) => user.activo === true);

        if (!Array.isArray(audience) || !audience.length || audience.includes("Todos")) {
            return users.filter((user) => user.id !== ctx.user.id);
        }

        return users.filter((user) => audience.includes(user.rol) && user.id !== ctx.user.id);

    }


    /* ========================================================
       2. MIS NOTIFICACIONES
       ======================================================== */

    const NOTIFICATION_TYPES = {
        tarea: ["Tarea", "blue"],
        calificacion: ["Calificación", "green"],
        convocatoria: ["Convocatoria", "purple"],
        tienda: ["Tienda", "orange"],
        pedido: ["Pedido", "orange"],
        horario: ["Horario", "teal"],
        tutoria: ["Tutoría", "teal"],
        servicio: ["Servicio social", "purple"],
        cuenta: ["Cuenta", "gray"],
        aviso: ["Aviso", "blue"],
        general: ["General", "gray"]
    };


    window.EscuelaPortalSections.push({

        id: "notificaciones",
        label: "Mis notificaciones",
        group: "MI CUENTA",
        icon: "mail",
        order: 90,

        render: async (container, ctx) => {

            const items = (await ctx.data.getByIndex("notificaciones", "usuarioId", ctx.user.id))
                .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));

            const unread = items.filter((item) => !item.leida).length;

            let filter = "";

            const list = el("div", { class: "ui-mail-list" });

            async function open(item) {

                await UI.show({
                    eyebrow: "CORREO SIMULADO",
                    title: item.asunto,
                    content: [
                        UI.details([
                            ["Para", item.correo || ctx.user.correo],
                            ["Fecha", UI.dateTime(item.fecha)],
                            ["Tipo", (NOTIFICATION_TYPES[item.tipo] || NOTIFICATION_TYPES.general)[0]]
                        ]),
                        el("div", { class: "portal-detail-content", text: item.cuerpo })
                    ]
                });

                if (!item.leida) {
                    item.leida = true;
                    await ctx.data.put("notificaciones", item);
                    ctx.updateNotifications();
                    draw();
                }

            }

            function draw() {

                const shown = items.filter((item) => {
                    if (filter === "unread") return !item.leida;
                    if (filter === "read") return item.leida;
                    return true;
                });

                if (!shown.length) {
                    UI.fill(list, UI.empty(
                        "Sin notificaciones",
                        "Aquí llegarán los avisos de tareas, calificaciones, convocatorias, tiendas y pedidos.",
                        "✉"
                    ));
                    return;
                }

                UI.fill(list, ...shown.map((item) => {
                    const type = NOTIFICATION_TYPES[item.tipo] || NOTIFICATION_TYPES.general;
                    return el("button", {
                        type: "button",
                        class: `ui-mail-item ${item.leida ? "is-read" : "is-unread"}`,
                        onclick: () => open(item)
                    }, [
                        el("span", { class: "ui-mail-dot", "aria-hidden": "true" }),
                        el("div", { class: "ui-mail-content" }, [
                            el("strong", { text: item.asunto }),
                            el("span", { class: "ui-mail-preview", text: item.cuerpo })
                        ]),
                        el("div", { class: "ui-mail-meta" }, [
                            UI.badge(type[0], type[1]),
                            el("small", { text: UI.dateTime(item.fecha) })
                        ])
                    ]);
                }));

            }

            draw();

            UI.mount(container, 
                UI.header({
                    eyebrow: "MI CUENTA",
                    title: "Mis notificaciones",
                    description: "Correos automáticos generados por la plataforma.",
                    actions: [
                        UI.button("Marcar todo como leído", async () => {
                            for (const item of items.filter((i) => !i.leida)) {
                                item.leida = true;
                                await ctx.data.put("notificaciones", item);
                            }
                            ctx.updateNotifications();
                            ctx.toast("Notificaciones marcadas como leídas.");
                            draw();
                        }, "secondary", { disabled: !unread })
                    ]
                }),
                UI.notice(
                    "Entorno local: los correos se simulan en esta bandeja. " +
                    "Al publicar la plataforma con servidor (PHP + PHPMailer) se enviarán a tu correo real.",
                    "info"
                ),
                UI.card({
                    eyebrow: "BANDEJA DE ENTRADA",
                    title: `${items.length} correo(s) · ${unread} sin leer`,
                    body: [
                        UI.filters([{
                            type: "select",
                            label: "Mostrar",
                            options: [
                                { value: "", label: "Todos" },
                                { value: "unread", label: "Sin leer" },
                                { value: "read", label: "Leídos" }
                            ],
                            onchange: (value) => { filter = value; draw(); }
                        }]),
                        list
                    ]
                })
            );

        }

    });


    /* ========================================================
       3. MI PERFIL
       ======================================================== */

    window.EscuelaPortalSections.push({

        id: "perfil",
        label: "Mi perfil",
        group: "MI CUENTA",
        icon: "users",
        order: 91,

        render: async (container, ctx) => {

            const [user, perfil] = await Promise.all([
                ctx.db.usuarios.getById(ctx.user.id),
                ctx.data.getPerfil(ctx.user.id)
            ]);

            const catalogs = await loadCatalogs(ctx.data);

            const pairs = [
                ["Nombre", user.nombre],
                ["Correo institucional", user.correo],
                [ctx.role === "Alumno" ? "Matrícula" : "Número de empleado", user.codigo || "No asignado"],
                ["Perfil", user.rol],
                ["Estado", user.activo ? "Activa" : "Inactiva"]
            ];

            if (ctx.role === "Alumno") {
                pairs.push(
                    ["Grupo", nameOf(catalogs.grupo, perfil.grupoId, "Sin grupo asignado")],
                    ["Carrera", perfil.carrera || "—"],
                    ["Semestre", perfil.semestre || "—"]
                );
            }

            if (ctx.role === "Docente") {
                pairs.push(["Cuota semanal de tutorías", `${perfil.cuotaTutoria || 0} h`]);
            }

            const fields = [
                {
                    name: "correoNotificaciones",
                    label: "Correo para notificaciones",
                    type: "email",
                    placeholder: user.correo,
                    help: "Si lo dejas vacío se usa tu correo institucional.",
                    full: true
                },
                { name: "telefono", label: "Teléfono", type: "tel", maxlength: 20 }
            ];

            if (ctx.role === "Alumno") {
                fields.push(
                    { name: "ofreceTutoria", label: "Ofrecer asesorías a compañeros", type: "checkbox", full: true },
                    { name: "materiasTutoria", label: "Materias en las que puedo asesorar", type: "text", full: true, maxlength: 200 }
                );
            }

            UI.mount(container, 
                UI.header({
                    eyebrow: "MI CUENTA",
                    title: "Mi perfil",
                    description: "Consulta tus datos y configura dónde recibir las notificaciones.",
                    actions: [
                        UI.button("Editar datos de contacto", async () => {
                            const saved = await UI.form({
                                eyebrow: "MI PERFIL",
                                title: "Datos de contacto",
                                fields,
                                values: perfil,
                                onSubmit: async (values) => {
                                    if (values.telefono && !/^[0-9+()\-\s]{7,20}$/.test(values.telefono)) {
                                        throw new Error("El teléfono no es válido.");
                                    }
                                    await ctx.data.savePerfil(ctx.user.id, values);
                                }
                            });
                            if (saved) {
                                ctx.toast("Perfil actualizado.");
                                ctx.rerender();
                            }
                        }, "primary"),
                        UI.button("Cambiar contraseña", () => {
                            document.getElementById("change-password-button").click();
                        })
                    ]
                }),
                UI.grid([
                    UI.card({ eyebrow: "CUENTA INSTITUCIONAL", title: "Datos generales", body: UI.details(pairs) }),
                    UI.card({
                        eyebrow: "NOTIFICACIONES",
                        title: "Contacto",
                        body: UI.details([
                            ["Correo de notificaciones", perfil.correoNotificaciones || `${user.correo} (institucional)`],
                            ["Teléfono", perfil.telefono || "No registrado"],
                            ctx.role === "Alumno"
                                ? ["Asesorías entre compañeros", perfil.ofreceTutoria
                                    ? `Sí · ${perfil.materiasTutoria || "sin materias indicadas"}`
                                    : "No"]
                                : null
                        ])
                    })
                ]),
                UI.notice(
                    "Los datos institucionales (nombre, correo, matrícula, grupo) solo los modifica Vinculación o Coordinación.",
                    "info"
                )
            );

        }

    });


    /* ========================================================
       4. GESTOR DE AVISOS
       Compatible con el formato del módulo avisos.js.
       ======================================================== */

    async function avisosManager(container, ctx, options) {

        const {
            eyebrow,
            title,
            description,
            categories,
            notifyType = "aviso",
            moduleName
        } = options;

        let filter = { search: "", estado: "", categoria: "" };

        const all = (await ctx.db.avisos.getAll())
            .filter((notice) => categories.includes(notice.categoria))
            .sort((a, b) => String(b.actualizadoEn || b.fecha || "").localeCompare(String(a.actualizadoEn || a.fecha || "")));

        const today = UI.todayKey();

        const status = (notice) => {
            if (notice.estado === "publicado" && notice.fechaVencimiento && notice.fechaVencimiento < today) {
                return "vencido";
            }
            return notice.estado || "borrador";
        };

        const STATUS = {
            publicado: ["Publicado", "green"],
            borrador: ["Borrador", "gray"],
            archivado: ["Cerrado", "orange"],
            vencido: ["Vencido", "red"]
        };

        const listHolder = el("div");

        async function edit(notice) {

            const values = notice
                ? {
                    ...notice,
                    destinatarios: notice.destinatarios && !notice.destinatarios.includes("Todos")
                        ? notice.destinatarios
                        : []
                }
                : { categoria: categories[0], prioridad: "normal", estado: "publicado", destinatarios: [] };

            const wasPublished = notice && notice.estado === "publicado";

            const saved = await UI.form({
                eyebrow: moduleName.toUpperCase(),
                title: notice ? "Editar publicación" : "Nueva publicación",
                wide: true,
                values,
                fields: [
                    { name: "titulo", label: "Título", required: true, full: true, maxlength: 120 },
                    { name: "contenido", label: "Contenido", type: "textarea", required: true, full: true, rows: 5 },
                    { name: "categoria", label: "Categoría", type: "select", options: categories },
                    {
                        name: "prioridad", label: "Prioridad", type: "select",
                        options: [
                            { value: "normal", label: "Normal" },
                            { value: "importante", label: "Importante" },
                            { value: "urgente", label: "Urgente" }
                        ]
                    },
                    {
                        name: "estado", label: "Estado", type: "select",
                        options: [
                            { value: "publicado", label: "Publicado" },
                            { value: "borrador", label: "Borrador" },
                            { value: "archivado", label: "Cerrado / archivado" }
                        ]
                    },
                    { name: "fechaVencimiento", label: "Fecha de cierre", type: "date", help: "Opcional. Después de esta fecha deja de mostrarse." },
                    {
                        name: "destinatarios",
                        label: "Dirigido a (sin selección = toda la comunidad)",
                        type: "checkboxes",
                        options: audienceOptions()
                    },
                    { name: "destacado", label: "Destacar en los portales", type: "checkbox", full: true }
                ],
                onSubmit: async (data) => {

                    if (data.titulo.length < 3) {
                        throw new Error("El título debe tener al menos 3 caracteres.");
                    }

                    const now = new Date().toISOString();

                    const audience = data.destinatarios.length ? data.destinatarios : ["Todos"];

                    const record = {
                        ...(notice || {}),
                        titulo: data.titulo,
                        contenido: data.contenido,
                        categoria: data.categoria,
                        prioridad: data.prioridad,
                        estado: data.estado,
                        destinatarios: audience,
                        destacado: data.destacado,
                        fechaVencimiento: data.fechaVencimiento || "",
                        actualizadoEn: now
                    };

                    if (!notice) {
                        Object.assign(record, {
                            fecha: now,
                            creadoEn: now,
                            autorId: ctx.user.id,
                            autorNombre: ctx.user.nombre,
                            autorRol: ctx.user.rol
                        });
                    }

                    if (data.estado === "publicado" && !record.fechaPublicacion) {
                        record.fechaPublicacion = now;
                    }

                    if (notice) {
                        await ctx.db.avisos.update(record);
                    } else {
                        record.id = await ctx.db.avisos.add(record);
                    }

                    await ctx.audit(notice ? "aviso_actualizado" : "aviso_creado", {
                        modulo: moduleName,
                        avisoId: record.id,
                        titulo: record.titulo
                    });

                    // Correo automático al publicar.

                    if (data.estado === "publicado" && !wasPublished) {
                        const users = await usersForAudience(ctx, audience);
                        await ctx.data.notifyMany(
                            users,
                            `${record.categoria}: ${record.titulo}`,
                            `${record.contenido}\n\nPublicado por ${ctx.user.nombre} (${ctx.user.rol}).` +
                            (record.fechaVencimiento ? `\nFecha de cierre: ${UI.date(record.fechaVencimiento)}.` : ""),
                            notifyType
                        );
                    }

                }
            });

            if (saved) {
                ctx.toast("Publicación guardada.");
                ctx.rerender();
            }

        }

        async function remove(notice) {

            const ok = await UI.confirm({
                title: "Eliminar publicación",
                message: `¿Eliminar «${notice.titulo}»?`,
                detail: "Si solo quieres cerrarla, edítala y cambia su estado a «Cerrado».",
                confirmLabel: "Eliminar",
                danger: true
            });

            if (!ok) {
                return;
            }

            await ctx.db.avisos.delete(notice.id);
            await ctx.audit("aviso_eliminado", { modulo: moduleName, avisoId: notice.id, titulo: notice.titulo });
            ctx.toast("Publicación eliminada.");
            ctx.rerender();

        }

        async function close(notice) {

            await ctx.db.avisos.update({ ...notice, estado: "archivado", actualizadoEn: new Date().toISOString() });
            await ctx.audit("aviso_actualizado", { modulo: moduleName, avisoId: notice.id, accion: "cierre" });
            ctx.toast("Publicación cerrada.");
            ctx.rerender();

        }

        function draw() {

            const search = UI.normalize(filter.search);

            const rows = all.filter((notice) => {
                return (!filter.estado || status(notice) === filter.estado) &&
                    (!filter.categoria || notice.categoria === filter.categoria) &&
                    (!search || UI.normalize(`${notice.titulo} ${notice.contenido}`).includes(search));
            });

            UI.fill(listHolder, UI.table({
                minWidth: 860,
                rows,
                empty: "Aún no hay publicaciones en estas categorías.",
                columns: [
                    {
                        label: "Publicación",
                        render: (n) => el("div", { class: "ui-cell-main" }, [
                            el("strong", { text: n.titulo }),
                            el("small", { text: `${n.autorNombre || "—"} · ${UI.date(n.fechaPublicacion || n.fecha)}` })
                        ])
                    },
                    { label: "Categoría", render: (n) => UI.badge(n.categoria, "blue") },
                    { label: "Dirigido a", render: (n) => audienceLabel(n.destinatarios) },
                    { label: "Cierre", render: (n) => n.fechaVencimiento ? UI.date(n.fechaVencimiento) : "Sin fecha" },
                    { label: "Estado", render: (n) => UI.badge(...STATUS[status(n)]) },
                    {
                        label: "Acciones",
                        render: (n) => UI.actions(
                            UI.smallButton("Editar", () => edit(n), "edit"),
                            n.estado === "publicado" ? UI.smallButton("Cerrar", () => close(n), "disable") : null,
                            UI.smallButton("Eliminar", () => remove(n), "delete")
                        )
                    }
                ]
            }));

        }

        draw();

        const count = (s) => all.filter((n) => status(n) === s).length;

        UI.mount(container, 
            UI.header({
                eyebrow,
                title,
                description,
                actions: [UI.button("+ Nueva publicación", () => edit(null), "primary")]
            }),
            UI.kpis([
                { label: "Publicadas", value: count("publicado"), desc: "Visibles en los portales", color: "icon-green", icon: "check" },
                { label: "Borradores", value: count("borrador"), desc: "Pendientes de publicar", color: "icon-blue", icon: "book" },
                { label: "Cerradas", value: count("archivado"), desc: "Archivadas", color: "icon-orange", icon: "clock" },
                { label: "Vencidas", value: count("vencido"), desc: "Fecha de cierre cumplida", color: "icon-red", icon: "alert" }
            ]),
            UI.card({
                eyebrow: "PUBLICACIONES",
                title: "Registro",
                description: "Al publicar se envía un correo (simulado) a los destinatarios.",
                body: [
                    UI.filters([
                        { type: "search", label: "Buscar", placeholder: "Título o contenido...", onchange: (v) => { filter.search = v; draw(); } },
                        {
                            type: "select", label: "Categoría",
                            options: [{ value: "", label: "Todas" }, ...categories],
                            onchange: (v) => { filter.categoria = v; draw(); }
                        },
                        {
                            type: "select", label: "Estado",
                            options: [
                                { value: "", label: "Todos" },
                                { value: "publicado", label: "Publicados" },
                                { value: "borrador", label: "Borradores" },
                                { value: "archivado", label: "Cerrados" },
                                { value: "vencido", label: "Vencidos" }
                            ],
                            onchange: (v) => { filter.estado = v; draw(); }
                        }
                    ]),
                    listHolder
                ]
            })
        );

    }


    /* ========================================================
       5. GESTOR DE EVENTOS (CALENDARIO)
       Mismo formato que calendario.js de Coordinación.
       ======================================================== */

    async function eventosManager(container, ctx, options) {

        const { eyebrow, title, description, categories, moduleName } = options;

        const events = (await ctx.db.eventos.getAll())
            .sort((a, b) => String(a.fechaInicio).localeCompare(String(b.fechaInicio)));

        const today = UI.todayKey();

        let mode = "upcoming";
        let category = "";

        const holder = el("div");

        const dateKey = (event) => String(event.fechaInicio || "").slice(0, 10);

        const cancelled = (event) => event.estado === "cancelado" || event.cancelado === true;

        async function edit(event) {

            const values = event
                ? {
                    ...event,
                    fecha: dateKey(event),
                    hora: String(event.fechaInicio).length > 10 ? String(event.fechaInicio).slice(11, 16) : "",
                    destinatarios: event.destinatarios && !event.destinatarios.includes("Todos") ? event.destinatarios : []
                }
                : { categoria: categories[0], estado: "programado", fecha: today, destinatarios: [] };

            const saved = await UI.form({
                eyebrow: moduleName.toUpperCase(),
                title: event ? "Editar fecha" : "Nueva fecha del calendario",
                wide: true,
                values,
                fields: [
                    { name: "titulo", label: "Título", required: true, full: true, maxlength: 120 },
                    { name: "descripcion", label: "Descripción", type: "textarea", full: true, rows: 2 },
                    { name: "fecha", label: "Fecha", type: "date", required: true },
                    { name: "hora", label: "Hora (opcional)", type: "time" },
                    { name: "fechaFin", label: "Fecha de término (opcional)", type: "date" },
                    { name: "ubicacion", label: "Lugar", maxlength: 120 },
                    { name: "categoria", label: "Tipo", type: "select", options: categories },
                    {
                        name: "estado", label: "Estado", type: "select",
                        options: [{ value: "programado", label: "Programado" }, { value: "cancelado", label: "Cancelado" }]
                    },
                    { name: "destinatarios", label: "Dirigido a (sin selección = toda la comunidad)", type: "checkboxes", options: audienceOptions() }
                ],
                onSubmit: async (data) => {

                    if (data.fechaFin && data.fechaFin < data.fecha) {
                        throw new Error("La fecha de término no puede ser anterior al inicio.");
                    }

                    const now = new Date().toISOString();

                    const record = {
                        ...(event || {}),
                        titulo: data.titulo,
                        descripcion: data.descripcion,
                        fechaInicio: data.hora ? `${data.fecha}T${data.hora}` : data.fecha,
                        fechaFin: data.fechaFin || "",
                        ubicacion: data.ubicacion,
                        categoria: data.categoria,
                        estado: data.estado,
                        cancelado: data.estado === "cancelado",
                        activo: true,
                        destinatarios: data.destinatarios.length ? data.destinatarios : ["Todos"],
                        actualizadoEn: now
                    };

                    if (event) {
                        await ctx.db.eventos.update(record);
                    } else {
                        Object.assign(record, { creadoEn: now, autorId: ctx.user.id, autorNombre: ctx.user.nombre });
                        record.id = await ctx.db.eventos.add(record);
                    }

                    await ctx.audit(event ? "evento_actualizado" : "evento_creado", {
                        modulo: moduleName,
                        eventoId: record.id,
                        titulo: record.titulo,
                        fecha: record.fechaInicio
                    });

                }
            });

            if (saved) {
                ctx.toast("Calendario actualizado.");
                ctx.rerender();
            }

        }

        async function remove(event) {

            if (!(await UI.confirm({
                title: "Eliminar fecha",
                message: `¿Eliminar «${event.titulo}» del calendario?`,
                confirmLabel: "Eliminar",
                danger: true
            }))) {
                return;
            }

            await ctx.db.eventos.delete(event.id);
            await ctx.audit("evento_eliminado", { modulo: moduleName, eventoId: event.id, titulo: event.titulo });
            ctx.toast("Fecha eliminada.");
            ctx.rerender();

        }

        function draw() {

            const rows = events.filter((event) => {
                if (category && event.categoria !== category) return false;
                if (mode === "upcoming") return !cancelled(event) && dateKey(event) >= today;
                if (mode === "past") return !cancelled(event) && dateKey(event) < today;
                if (mode === "cancelled") return cancelled(event);
                return true;
            });

            if (mode === "past") {
                rows.reverse();
            }

            UI.fill(holder, UI.table({
                minWidth: 820,
                rows,
                empty: "No hay fechas registradas con estos filtros.",
                columns: [
                    {
                        label: "Fecha",
                        render: (e) => el("div", { class: "ui-cell-main" }, [
                            el("strong", { text: UI.date(dateKey(e)) }),
                            el("small", {
                                text: (String(e.fechaInicio).length > 10 ? `${String(e.fechaInicio).slice(11, 16)} h` : "Todo el día") +
                                    (e.fechaFin && e.fechaFin !== dateKey(e) ? ` · al ${UI.date(e.fechaFin)}` : "")
                            })
                        ])
                    },
                    {
                        label: "Actividad",
                        render: (e) => el("div", { class: "ui-cell-main" }, [
                            el("strong", { text: e.titulo }),
                            el("small", { text: e.ubicacion || e.descripcion || "" })
                        ])
                    },
                    { label: "Tipo", render: (e) => UI.badge(e.categoria || "Institucional", e.categoria === "Día inhábil" ? "red" : e.categoria === "Examen" ? "orange" : "teal") },
                    { label: "Dirigido a", render: (e) => audienceLabel(e.destinatarios) },
                    { label: "Estado", render: (e) => cancelled(e) ? UI.badge("Cancelado", "red") : UI.badge("Programado", "green") },
                    {
                        label: "Acciones",
                        render: (e) => UI.actions(
                            UI.smallButton("Editar", () => edit(e), "edit"),
                            UI.smallButton("Eliminar", () => remove(e), "delete")
                        )
                    }
                ]
            }));

        }

        draw();

        const upcoming = events.filter((e) => !cancelled(e) && dateKey(e) >= today);

        UI.mount(container, 
            UI.header({
                eyebrow,
                title,
                description,
                actions: [UI.button("+ Nueva fecha", () => edit(null), "primary")]
            }),
            UI.kpis([
                { label: "Próximas fechas", value: upcoming.length, desc: "Programadas desde hoy", color: "icon-teal", icon: "calendar" },
                { label: "Exámenes", value: upcoming.filter((e) => e.categoria === "Examen").length, desc: "Próximos", color: "icon-orange", icon: "book" },
                { label: "Entregas", value: upcoming.filter((e) => e.categoria === "Entrega").length, desc: "Próximas", color: "icon-blue", icon: "clock" },
                { label: "Días inhábiles", value: upcoming.filter((e) => e.categoria === "Día inhábil").length, desc: "Próximos", color: "icon-red", icon: "alert" }
            ]),
            UI.card({
                eyebrow: "AGENDA OFICIAL",
                title: "Fechas del ciclo escolar",
                description: "Las fechas aparecen en los portales y en el calendario de Coordinación.",
                body: [
                    UI.filters([
                        {
                            type: "select", label: "Mostrar",
                            options: [
                                { value: "upcoming", label: "Próximas" },
                                { value: "past", label: "Pasadas" },
                                { value: "cancelled", label: "Canceladas" },
                                { value: "all", label: "Todas" }
                            ],
                            onchange: (v) => { mode = v; draw(); }
                        },
                        {
                            type: "select", label: "Tipo",
                            options: [{ value: "", label: "Todos" }, ...categories],
                            onchange: (v) => { category = v; draw(); }
                        }
                    ]),
                    holder
                ]
            })
        );

    }


    /* ========================================================
       6. INTERFAZ PÚBLICA
       ======================================================== */

    window.EscuelaComun = Object.freeze({
        ROLES,
        ROLE_LABELS,
        loadCatalogs,
        userMap,
        nameOf,
        weekStart,
        isThisWeek,
        weekdayOf,
        audienceOptions,
        audienceLabel,
        usersForAudience,
        avisosManager,
        eventosManager
    });


})();
