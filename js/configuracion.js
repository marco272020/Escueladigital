
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: configuracion.js
   MÓDULO: CONFIGURACIÓN DEL SISTEMA

   - Datos institucionales (almacén "configuracion",
     clave "institucion").
   - Información de almacenamiento local.
   - Respaldo en JSON sin datos criptográficos.
   ============================================================ */

(function () {

    "use strict";

    const $ = (id) => document.getElementById(id);

    const SETTINGS_KEY = "institucion";

    const FIELDS = {
        nombre: "inst-name",
        siglas: "inst-short",
        plantel: "inst-campus",
        cicloEscolar: "inst-cycle",
        correo: "inst-email",
        telefono: "inst-phone",
        direccion: "inst-address"
    };

    // Campos de usuarios que nunca salen en un respaldo.

    const SECRET_FIELDS = [
        "passwordHash",
        "passwordSalt",
        "passwordIterations",
        "passwordAlgorithm"
    ];

    let ctx = null;
    let U = null;
    let saving = false;


    /* ========================================================
       1. DATOS INSTITUCIONALES
       ======================================================== */

    function setMessage(message, type = "error") {

        const element = $("institution-message");

        element.textContent = message;
        element.className = message ? `form-message ${type}` : "form-message";

    }


    function fillForm(settings) {

        Object.entries(FIELDS).forEach(([key, id]) => {
            $(id).value = settings && settings[key] ? settings[key] : "";
        });

        U.setText(
            $("settings-updated"),
            settings && settings.actualizadoEn
                ? `Actualizado ${U.formatDate(settings.actualizadoEn)}`
                : "Sin guardar"
        );

    }


    function readForm() {

        const data = {};

        Object.entries(FIELDS).forEach(([key, id]) => {
            data[key] = $(id).value.trim().replace(/[ \t]+/g, " ");
        });

        if (data.nombre.length < 3) {
            throw new Error("Introduce el nombre de la institución.");
        }

        if (
            data.correo &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.correo)
        ) {
            throw new Error("El correo de contacto no es válido.");
        }

        if (data.telefono && !/^[0-9+()\-\s]{7,30}$/.test(data.telefono)) {
            throw new Error("El teléfono solo puede contener números y + ( ) -.");
        }

        data.siglas = data.siglas.toUpperCase();

        return data;

    }


    async function handleSave(event) {

        event.preventDefault();

        if (saving) {
            return;
        }

        setMessage("");

        let data;

        try {
            data = readForm();
        } catch (error) {
            setMessage(error.message);
            return;
        }

        saving = true;

        const button = $("save-institution-button");

        button.disabled = true;
        button.textContent = "Guardando...";

        try {

            if (!(await ctx.verifySession())) {
                return;
            }

            const previous = await ctx.db.configuracion.get(SETTINGS_KEY);

            const changed = Object.keys(FIELDS).filter((key) => {
                return (previous ? previous[key] || "" : "") !== data[key];
            });

            await ctx.db.configuracion.save({
                clave: SETTINGS_KEY,
                ...data,
                actualizadoEn: new Date().toISOString(),
                actualizadoPor: ctx.user.id
            });

            await ctx.audit("configuracion_actualizada", {
                seccion: "Datos institucionales",
                campos: changed.join(", ") || "sin cambios"
            });

            setMessage("Los datos institucionales se guardaron correctamente.", "success");
            ctx.toast("Configuración guardada.", "success");

            await ctx.refresh({ silent: true });

        } catch (error) {

            console.error(error);
            setMessage("No fue posible guardar la configuración.");

        } finally {

            saving = false;
            button.disabled = false;
            button.textContent = "Guardar cambios";

        }

    }


    /* ========================================================
       2. ALMACENAMIENTO
       ======================================================== */

    function formatBytes(bytes) {

        if (typeof bytes !== "number" || !Number.isFinite(bytes)) {
            return "No disponible";
        }

        const units = ["B", "KB", "MB", "GB"];

        let index = 0;
        let value = bytes;

        while (value >= 1024 && index < units.length - 1) {
            value /= 1024;
            index++;
        }

        return new Intl.NumberFormat("es-MX", {
            maximumFractionDigits: 2
        }).format(value) + " " + units[index];

    }


    async function renderStorage(counts) {

        const connection = await ctx.db.open();

        U.setText($("cfg-db-name"), connection.name);
        U.setText($("cfg-db-version"), connection.version);
        U.setText($("cfg-count-users"), U.formatNumber(counts.users));
        U.setText($("cfg-count-notices"), U.formatNumber(counts.notices));
        U.setText($("cfg-count-events"), U.formatNumber(counts.events));
        U.setText($("cfg-count-audit"), U.formatNumber(counts.audit));

        let usage = "No disponible";
        let persisted = null;

        try {

            if (navigator.storage && navigator.storage.estimate) {
                const estimate = await navigator.storage.estimate();
                usage = formatBytes(estimate.usage);
            }

            if (navigator.storage && navigator.storage.persisted) {
                persisted = await navigator.storage.persisted();
            }

        } catch (error) {
            console.warn("No se pudo consultar el almacenamiento:", error);
        }

        U.setText($("cfg-storage"), usage);

        const badge = $("persist-badge");

        const button = $("persist-button");

        if (persisted === true) {
            badge.className = "system-status-badge ready";
            badge.textContent = "Protegido";
            button.hidden = true;
        } else if (persisted === false) {
            badge.className = "system-status-badge";
            badge.textContent = "Sin protección";
            button.hidden = !(navigator.storage && navigator.storage.persist);
        } else {
            badge.className = "system-status-badge";
            badge.textContent = "No disponible";
            button.hidden = true;
        }

    }


    async function requestPersistence() {

        try {

            const granted = await navigator.storage.persist();

            ctx.toast(
                granted
                    ? "El navegador protegerá los datos de Escuela Digital."
                    : "El navegador no concedió la protección. Descarga respaldos con regularidad.",
                granted ? "success" : "warning"
            );

        } catch (error) {

            console.error(error);
            ctx.toast("No fue posible solicitar la protección.", "error");

        }

        await ctx.refresh({ silent: true });

    }


    /* ========================================================
       3. RESPALDO
       ======================================================== */

    async function downloadBackup() {

        if (!(await ctx.verifySession())) {
            return;
        }

        const button = $("backup-button");

        button.disabled = true;

        try {

            const [users, notices, events, audit, institution] = await Promise.all([
                ctx.db.usuarios.getAll(),
                ctx.db.avisos.getAll(),
                ctx.db.eventos.getAll(),
                ctx.db.auditoria.getAll(),
                ctx.db.configuracion.get(SETTINGS_KEY)
            ]);

            const safeUsers = users.map((user) => {
                const copy = { ...user };
                SECRET_FIELDS.forEach((field) => { delete copy[field]; });
                copy.credencialesConfiguradas = Boolean(user.passwordHash);
                return copy;
            });

            // Datos de los módulos operativos (sin archivos de entregas).

            const academico = {};

            if (window.EscuelaData) {
                await window.EscuelaData.open();
                for (const store of window.EscuelaData.stores) {
                    const records = await window.EscuelaData.getAll(store);
                    academico[store] = store === "entregas"
                        ? records.map(({ archivo, ...rest }) => rest)
                        : records;
                }
            }

            const backup = {
                aplicacion: "Escuela Digital",
                formato: 1,
                generadoEn: new Date().toISOString(),
                generadoPor: ctx.user.correo,
                nota: "Respaldo sin contraseñas ni datos criptográficos.",
                institucion: institution || null,
                usuarios: safeUsers,
                avisos: notices,
                eventos: events,
                auditoria: audit,
                academico
            };

            U.downloadFile(
                `respaldo-escuela-digital-${U.toLocalDateKey(new Date())}.json`,
                JSON.stringify(backup, null, 2),
                "application/json"
            );

            await ctx.audit("respaldo_descargado", {
                usuarios: users.length,
                avisos: notices.length,
                eventos: events.length
            });

            ctx.toast("Respaldo descargado.", "success");

        } catch (error) {

            console.error(error);
            ctx.toast("No fue posible generar el respaldo.", "error");

        } finally {

            button.disabled = false;

        }

    }


    /* ========================================================
       4. DATOS DE PRUEBA

       Crea registros ficticios para probar todos los perfiles:
       usuarios con contraseña conocida, catálogos, horario
       publicado, tienda, saldo virtual, avisos y eventos.
       ======================================================== */

    const DEMO_KEY = "datosPrueba";

    const DEMO_PASSWORD = "Prueba#2026ok";

    const DEMO_USERS = [
        { nombre: "Valeria Ríos", correo: "vinculacion@escuela.test", codigo: "VIN-001", rol: "Vinculación" },
        { nombre: "Arturo Mendoza", correo: "administracion@escuela.test", codigo: "ADM-001", rol: "Administración" },
        { nombre: "Laura Gómez", correo: "docente1@escuela.test", codigo: "DOC-001", rol: "Docente" },
        { nombre: "Carlos Herrera", correo: "docente2@escuela.test", codigo: "DOC-002", rol: "Docente" },
        { nombre: "Ana López", correo: "alumno1@escuela.test", codigo: "A2026001", rol: "Alumno" },
        { nombre: "Luis Pérez", correo: "alumno2@escuela.test", codigo: "A2026002", rol: "Alumno" },
        { nombre: "María Torres", correo: "alumno3@escuela.test", codigo: "A2026003", rol: "Alumno" }
    ];


    function dayKey(offset) {

        const date = new Date();
        date.setDate(date.getDate() + offset);
        return U.toLocalDateKey(date);

    }


    async function generateDemo(button, status) {

        const DATA = window.EscuelaData;

        if (!DATA) {
            throw new Error("No se encontró academico-db.js.");
        }

        if (!(await ctx.verifySession())) {
            return;
        }

        const existing = await ctx.db.usuarios.getAll();

        const taken = DEMO_USERS.filter((d) => existing.some((u) => u.correo === d.correo || String(u.codigo || "").toUpperCase() === d.codigo));

        if (taken.length) {
            throw new Error(`Ya existen cuentas con los datos de prueba (${taken.map((t) => t.correo).join(", ")}).`);
        }

        button.disabled = true;

        const step = (text) => { status.textContent = text; };

        const now = new Date().toISOString();

        // 1. Usuarios (cada contraseña se cifra con PBKDF2).

        const ids = {};

        for (const demo of DEMO_USERS) {
            step(`Creando cuenta de ${demo.nombre}...`);
            const credentials = await ctx.auth.createPasswordCredentials(DEMO_PASSWORD);
            ids[demo.correo] = await ctx.db.usuarios.add({
                ...demo, activo: true, creadoEn: now, actualizadoEn: now, datosPrueba: true, ...credentials
            });
        }

        const id = (n) => ids[`${n}@escuela.test`];

        step("Creando catálogos y horarios...");

        await DATA.open();

        // 2. Catálogos.

        const materias = [];
        for (const m of [
            { nombre: "Programación Web", clave: "PW-01", horasSemana: 4 },
            { nombre: "Bases de Datos", clave: "BD-01", horasSemana: 4 },
            { nombre: "Redes de Computadoras", clave: "RC-01", horasSemana: 3 },
            { nombre: "Matemáticas Discretas", clave: "MD-01", horasSemana: 3 }
        ]) materias.push(await DATA.add("materias", m));

        const aulas = [];
        for (const a of [
            { nombre: "Aula 101", tipo: "Salón", capacidad: 35 },
            { nombre: "Laboratorio de Cómputo 1", tipo: "Laboratorio", capacidad: 30 },
            { nombre: "Aula 102", tipo: "Salón", capacidad: 35 }
        ]) aulas.push(await DATA.add("aulas", a));

        const grupoA = await DATA.add("grupos", { nombre: "1A Sistemas", carrera: "Ing. en Sistemas Computacionales", semestre: 1 });
        const grupoB = await DATA.add("grupos", { nombre: "3B Sistemas", carrera: "Ing. en Sistemas Computacionales", semestre: 3 });

        // 3. Perfiles.

        await DATA.savePerfil(id("docente1"), { cuotaTutoria: 4 });
        await DATA.savePerfil(id("docente2"), { cuotaTutoria: 3 });
        await DATA.savePerfil(id("alumno1"), { grupoId: grupoA, carrera: "Ing. en Sistemas Computacionales", semestre: 1, metaServicio: 480, estatusTitulacion: "No iniciado", ofreceTutoria: true, materiasTutoria: "Matemáticas Discretas" });
        await DATA.savePerfil(id("alumno2"), { grupoId: grupoA, carrera: "Ing. en Sistemas Computacionales", semestre: 1, metaServicio: 480, estatusTitulacion: "No iniciado" });
        await DATA.savePerfil(id("alumno3"), { grupoId: grupoB, carrera: "Ing. en Sistemas Computacionales", semestre: 3, metaServicio: 480, estatusTitulacion: "En trámite" });

        // 4. Disponibilidad y horario publicado (sin empalmes).

        const bloques = (horas) => [1, 2, 3, 4, 5].flatMap((d) => horas.map((h) => `${d}-${h}`));

        await DATA.put("disponibilidad", { docenteId: id("docente1"), bloques: bloques([8, 9, 10, 11, 12, 13]), actualizadoEn: now });
        await DATA.put("disponibilidad", { docenteId: id("docente2"), bloques: bloques([10, 11, 12, 13, 14, 15]), actualizadoEn: now });

        const clases = [
            [id("docente1"), materias[0], aulas[1], grupoA, 1, 8], [id("docente1"), materias[0], aulas[1], grupoA, 3, 8],
            [id("docente1"), materias[1], aulas[1], grupoB, 2, 9], [id("docente1"), materias[1], aulas[1], grupoB, 4, 9],
            [id("docente2"), materias[2], aulas[0], grupoA, 2, 11], [id("docente2"), materias[2], aulas[0], grupoA, 4, 11],
            [id("docente2"), materias[3], aulas[2], grupoB, 1, 12], [id("docente2"), materias[3], aulas[2], grupoB, 3, 12]
        ];

        for (const [docenteId, materiaId, aulaId, grupoId, dia, hora] of clases) {
            await DATA.add("horarios", { docenteId, materiaId, aulaId, grupoId, dia, hora, publicado: true, publicadoEn: now });
        }

        // 5. Actividad, calificación y tutoría.

        step("Creando actividades, tienda y avisos...");

        await DATA.add("actividades", {
            docenteId: id("docente1"), materiaId: materias[0], grupoId: grupoA,
            titulo: "Maquetación de una página personal", tipo: "Tarea",
            descripcion: "Crea una página HTML con tu presentación personal usando etiquetas semánticas.",
            rubrica: "Estructura semántica 40% · Estilos CSS 30% · Entrega a tiempo 30%",
            fechaLimite: dayKey(5), valor: 10, creadoEn: now
        });

        await DATA.add("calificaciones", {
            alumnoId: id("alumno1"), docenteId: id("docente1"), materiaId: materias[0], grupoId: grupoA,
            evaluacion: "Parcial 1", calificacion: 9.2, comentario: "Buen trabajo.", fecha: now
        });

        await DATA.add("tutorias", {
            alumnoId: id("alumno2"), tutorId: id("docente1"), tutorRol: "Docente",
            fecha: dayKey(1), hora: "10:00", tema: "Dudas de Programación Web",
            estado: "solicitada", validada: false, horas: 1, creadoEn: now
        });

        await DATA.add("reportesServicio", {
            alumnoId: id("alumno3"), mes: dayKey(-20).slice(0, 7), horas: 60,
            institucion: "Biblioteca municipal", descripcion: "Catalogación de libros y apoyo en talleres.",
            estado: "pendiente", fecha: now
        });

        // 6. Tiendas, productos y saldo virtual.

        const tienda = await DATA.add("tiendas", {
            alumnoId: id("alumno2"), nombre: "Snacks Luis", descripcion: "Botanas y bebidas para el receso.",
            categoria: "Alimentos", horario: "Lun–Vie 10:00–14:00", estado: "activa",
            solicitadoEn: now, aprobadaEn: now, revisadoPor: id("administracion")
        });

        for (const p of [
            { nombre: "Galletas de avena", descripcion: "Paquete de 3 piezas", precio: 15, stock: 20 },
            { nombre: "Agua de jamaica", descripcion: "Vaso de 500 ml", precio: 18, stock: 15 },
            { nombre: "Sándwich de jamón", descripcion: "Pan integral", precio: 30, stock: 8 }
        ]) await DATA.add("productos", { ...p, tiendaId: tienda, activo: true });

        await DATA.add("tiendas", {
            alumnoId: id("alumno3"), nombre: "Pulseras María", descripcion: "Pulseras artesanales tejidas a mano.",
            categoria: "Artesanías", horario: "Martes y jueves 12:00–13:00", estado: "pendiente", solicitadoEn: now
        });

        for (const n of ["alumno1", "alumno2", "alumno3"]) {
            await DATA.moverSaldo(id(n), 300, "recarga", "Saldo inicial de prueba");
        }

        // 7. Fondos.

        await DATA.add("presupuestos", { actividad: "Semana cultural", monto: 15000, descripcion: "Eventos culturales del ciclo." });
        await DATA.add("fondos", { tipo: "ingreso", concepto: "Cuotas de laboratorio", monto: 25000, actividad: "", fecha: dayKey(-10), registradoPor: id("administracion") });
        await DATA.add("fondos", { tipo: "egreso", concepto: "Sonido y escenario", monto: 6200, actividad: "Semana cultural", fecha: dayKey(-3), registradoPor: id("administracion") });

        // 8. Avisos y eventos (base institucional).

        const aviso = (data) => ({
            prioridad: "normal", estado: "publicado", destacado: false, fechaVencimiento: "",
            fecha: now, fechaPublicacion: now, creadoEn: now, actualizadoEn: now, ...data
        });

        await ctx.db.avisos.add(aviso({
            titulo: "Convocatoria de becas de excelencia académica",
            contenido: "Alumnos con promedio mínimo de 9.0 pueden postularse. Entrega tu solicitud en Vinculación.",
            categoria: "Becas", prioridad: "importante", destinatarios: ["Alumno"], destacado: true,
            fechaVencimiento: dayKey(20), autorId: id("vinculacion"), autorNombre: "Valeria Ríos", autorRol: "Vinculación"
        }));

        await ctx.db.avisos.add(aviso({
            titulo: "Mantenimiento del Laboratorio de Cómputo 1",
            contenido: "El sábado se dará mantenimiento a los equipos. El laboratorio permanecerá cerrado.",
            categoria: "Mantenimiento", destinatarios: ["Todos"],
            autorId: id("administracion"), autorNombre: "Arturo Mendoza", autorRol: "Administración"
        }));

        await ctx.db.eventos.add({
            titulo: "Primer examen parcial", descripcion: "Aplicación de exámenes del primer parcial.",
            fechaInicio: dayKey(7), fechaFin: dayKey(11), ubicacion: "Aulas asignadas", categoria: "Examen",
            destinatarios: ["Alumno", "Docente"], estado: "programado", activo: true, creadoEn: now
        });

        // 9. Bienvenida y registro.

        for (const demo of DEMO_USERS) {
            await DATA.notify({ id: ids[demo.correo], correo: demo.correo }, "Bienvenido a Escuela Digital",
                `Tu cuenta de ${demo.rol} de prueba está lista.`, "cuenta");
        }

        await ctx.db.configuracion.save({
            clave: DEMO_KEY,
            usuarios: DEMO_USERS.map((d) => ({ nombre: d.nombre, correo: d.correo, rol: d.rol })),
            creadoEn: now
        });

        await ctx.audit("datos_prueba_generados", { usuarios: DEMO_USERS.length });

    }


    async function renderDemoCard() {

        const UI = window.EscuelaUI;

        if (!UI) {
            return;
        }

        const record = await ctx.db.configuracion.get(DEMO_KEY);

        let holder = document.getElementById("demo-data-card");

        const card = UI.card({
            eyebrow: "DATOS DE PRUEBA",
            title: "Entorno de demostración",
            className: "demo-card",
            body: record
                ? [
                    UI.notice(`Datos de prueba generados el ${UI.dateTime(record.creadoEn)}. Todas las cuentas usan la contraseña ${DEMO_PASSWORD}`, "success"),
                    UI.table({
                        rows: record.usuarios,
                        columns: [
                            { label: "Perfil", render: (u) => UI.el("span", { class: `role-badge role-${UI.normalize(u.rol)}`, text: u.rol }) },
                            { label: "Nombre", render: (u) => u.nombre },
                            { label: "Correo para iniciar sesión", render: (u) => UI.el("code", { text: u.correo }) }
                        ]
                    })
                ]
                : [
                    UI.el("p", { class: "dashboard-card-description", text: "Crea cuentas ficticias de Vinculación, Administración, 2 docentes y 3 alumnos, además de materias, aulas, grupos, un horario publicado, una tienda aprobada y otra pendiente, saldo virtual, avisos y un examen en el calendario. Sirve para probar todos los perfiles." }),
                    UI.el("p", { class: "ui-muted", id: "demo-status", text: "" }),
                    UI.button("Generar datos de prueba", async (event) => {
                        const button = event.currentTarget;
                        const status = document.getElementById("demo-status");
                        try {
                            await generateDemo(button, status);
                            ctx.toast("Datos de prueba generados.", "success");
                            await ctx.refresh({ silent: true });
                        } catch (error) {
                            console.error(error);
                            status.textContent = "";
                            button.disabled = false;
                            ctx.toast(error.message || "No fue posible generar los datos.", "error");
                        }
                    }, "primary")
                ]
        });

        card.id = "demo-data-card";

        if (holder) {
            holder.replaceWith(card);
        } else {
            const backup = document.getElementById("backup-button").closest(".content-card");
            backup.after(card);
        }

    }


    /* ========================================================
       5. REGISTRO DEL MÓDULO
       ======================================================== */

    window.EscuelaModulo.register({

        name: "Configuración",

        init: function (context) {

            ctx = context;
            U = context.utils;

            $("institution-form").addEventListener("submit", handleSave);
            $("backup-button").addEventListener("click", downloadBackup);
            $("persist-button").addEventListener("click", requestPersistence);

        },

        refresh: async function (context) {

            const [settings, users, notices, events, audit] = await Promise.all([
                context.db.configuracion.get(SETTINGS_KEY),
                context.db.usuarios.count(),
                context.db.avisos.count(),
                context.db.eventos.getAll(),
                context.db.auditoria.getAll()
            ]);

            if (!saving) {
                fillForm(settings);
            }

            await renderStorage({
                users,
                notices,
                events: events.length,
                audit: audit.length
            });

            await renderDemoCard();

        }

    });


})();
