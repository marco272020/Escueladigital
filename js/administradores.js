
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: administradores.js
   MÓDULO: GESTIÓN DE ADMINISTRADORES (COORDINACIÓN)

   Asigna a cada usuario de Vinculación y Administración
   los módulos que puede utilizar en su portal, y permite
   activar o desactivar sus cuentas. El alta de nuevas
   cuentas se realiza en Usuarios (coordinador.html).
   ============================================================ */

(function () {

    "use strict";

    const UI = window.EscuelaUI;
    const DATA = window.EscuelaData;
    const el = UI.el;

    const MODULES = {
        "Vinculación": [
            { value: "usuarios", label: "Gestión de usuarios" },
            { value: "convocatorias", label: "Convocatorias y becas" },
            { value: "calendario", label: "Calendario escolar" },
            { value: "servicio", label: "Servicio social y titulación" },
            { value: "tutorias", label: "Control de tutorías" }
        ],
        "Administración": [
            { value: "horarios", label: "Generador de horarios" },
            { value: "tiendas", label: "Aprobación de tiendas" },
            { value: "fondos", label: "Control de fondos" },
            { value: "actividades", label: "Actividades internas" }
        ]
    };

    let ctx = null;


    function modulesOf(user, permisos) {

        const record = permisos.get(user.id);

        const all = MODULES[user.rol].map((m) => m.value);

        // Sin registro: acceso completo a los módulos de su perfil.

        return record && Array.isArray(record.modulos) ? record.modulos.filter((m) => all.includes(m)) : all;

    }


    async function editPermissions(user, permisos) {

        const saved = await UI.form({
            eyebrow: "PERMISOS",
            title: user.nombre,
            intro: `Perfil: ${user.rol}. Los módulos desmarcados aparecerán bloqueados en su portal.`,
            values: { modulos: modulesOf(user, permisos) },
            fields: [{ name: "modulos", label: "Módulos habilitados", type: "checkboxes", options: MODULES[user.rol] }],
            submitLabel: "Guardar permisos",
            onSubmit: async (data) => {

                await DATA.put("permisos", {
                    usuarioId: user.id,
                    modulos: data.modulos,
                    actualizadoEn: new Date().toISOString(),
                    actualizadoPor: ctx.user.id
                });

                const labels = MODULES[user.rol]
                    .filter((m) => data.modulos.includes(m.value))
                    .map((m) => m.label);

                await DATA.notify(user, "Permisos actualizados",
                    `Coordinación General actualizó tus permisos.\nMódulos habilitados: ${labels.join(", ") || "ninguno"}.`, "cuenta");

                await ctx.audit("permisos_actualizados", { cuenta: user.correo, modulos: data.modulos.join(", ") || "ninguno" });

            }
        });

        if (saved) {
            ctx.toast("Permisos guardados.");
            await ctx.refresh({ silent: true });
        }

    }


    async function toggleAccount(user) {

        const activo = user.activo !== true;

        if (!(await UI.confirm({
            title: activo ? "Activar cuenta" : "Dar de baja",
            message: `${activo ? "Activar" : "Desactivar"} la cuenta de ${user.nombre} (${user.rol})?`,
            detail: activo ? null : "No podrá iniciar sesión mientras esté inactiva. Sus registros se conservan.",
            confirmLabel: activo ? "Activar" : "Desactivar",
            danger: !activo
        }))) return;

        const current = await ctx.db.usuarios.getById(user.id);

        await ctx.db.usuarios.update({ ...current, activo, actualizadoEn: new Date().toISOString() });

        await ctx.audit(activo ? "usuario_activado" : "usuario_desactivado", { cuenta: user.correo });

        ctx.toast(activo ? "Cuenta activada." : "Cuenta desactivada.");

        await ctx.refresh({ silent: true });

    }


    window.EscuelaModulo.register({

        name: "Administradores",

        init: (context) => { ctx = context; },

        refresh: async (context) => {

            await DATA.open();

            const [users, permisosList] = await Promise.all([
                context.db.usuarios.getAll(),
                DATA.getAll("permisos")
            ]);

            const permisos = new Map(permisosList.map((p) => [p.usuarioId, p]));

            const admins = users
                .filter((u) => u.rol === "Vinculación" || u.rol === "Administración")
                .sort((a, b) => `${a.rol}${a.nombre}`.localeCompare(`${b.rol}${b.nombre}`, "es"));

            const restricted = admins.filter((u) => modulesOf(u, permisos).length < MODULES[u.rol].length);

            UI.fill(document.getElementById("module-root"), 
                UI.kpis([
                    { label: "Vinculación", value: admins.filter((u) => u.rol === "Vinculación").length, desc: "Cuentas registradas", color: "icon-purple", icon: "users" },
                    { label: "Administración", value: admins.filter((u) => u.rol === "Administración").length, desc: "Cuentas registradas", color: "icon-orange", icon: "users" },
                    { label: "Activas", value: admins.filter((u) => u.activo).length, desc: "Pueden iniciar sesión", color: "icon-green", icon: "check" },
                    { label: "Con acceso restringido", value: restricted.length, desc: "Algún módulo bloqueado", color: "icon-red", icon: "alert" }
                ]),
                UI.card({
                    eyebrow: "CUENTAS ADMINISTRATIVAS",
                    title: "Permisos por módulo",
                    description: "Por defecto cada cuenta tiene acceso a todos los módulos de su perfil. Desmarca los que no deba utilizar.",
                    body: UI.table({
                        minWidth: 960,
                        rows: admins,
                        empty: "Aún no hay cuentas de Vinculación o Administración. Regístralas en «Usuarios».",
                        columns: [
                            { label: "Usuario", render: (u) => el("div", { class: "user-cell" }, [el("div", { class: "table-avatar", text: UI.initials(u.nombre) }), el("div", { class: "ui-cell-main" }, [el("strong", { text: u.nombre }), el("small", { text: u.correo })])]) },
                            { label: "Perfil", render: (u) => el("span", { class: `role-badge role-${UI.normalize(u.rol)}`, text: u.rol }) },
                            {
                                label: "Módulos habilitados",
                                render: (u) => {
                                    const enabled = modulesOf(u, permisos);
                                    return el("div", { class: "ui-badge-list" }, MODULES[u.rol].map((m) =>
                                        UI.badge(m.label, enabled.includes(m.value) ? "green" : "gray")));
                                }
                            },
                            { label: "Estado", render: (u) => u.activo ? UI.badge("Activa", "green") : UI.badge("Inactiva", "gray") },
                            {
                                label: "Acciones",
                                render: (u) => UI.actions(
                                    UI.smallButton("Permisos", () => editPermissions(u, permisos), "credentials"),
                                    UI.smallButton(u.activo ? "Dar de baja" : "Activar", () => toggleAccount(u), u.activo ? "disable" : "enable")
                                )
                            }
                        ]
                    })
                }),
                UI.notice("Para dar de alta un administrador, usa «+ Alta de administrador» (módulo Usuarios) con el perfil Vinculación o Administración.", "info")
            );

        }

    });


})();
