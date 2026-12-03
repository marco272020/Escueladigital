
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: portal-ui.js
   COMPONENTES DE INTERFAZ COMPARTIDOS

   Construye encabezados, indicadores, tarjetas, tablas,
   pestañas, formularios en ventana modal, confirmaciones
   y la cuadrícula semanal de horarios, reutilizando las
   clases de styles.css, coordinador.css y
   panel-coordinador.css.

   Todo el contenido se inserta con textContent: los datos
   de usuario nunca se interpretan como HTML.
   ============================================================ */

(function () {

    "use strict";


    /* ========================================================
       1. CONSTRUCCIÓN DE ELEMENTOS
       ======================================================== */

    /*
       el("div", { class: "x", text: "Hola", onclick: fn }, [hijos])
       Atributos especiales: class, text, html no existe (seguridad),
       dataset (objeto), on<evento> (función), hidden, disabled, value.
    */

    function el(tag, attributes = {}, children = []) {

        const element = document.createElement(tag);

        Object.entries(attributes || {}).forEach(([key, value]) => {

            if (value === null || value === undefined || value === false) {
                return;
            }

            if (key === "class") {
                element.className = value;
            } else if (key === "text") {
                element.textContent = String(value);
            } else if (key === "dataset") {
                Object.assign(element.dataset, value);
            } else if (key.startsWith("on") && typeof value === "function") {
                element.addEventListener(key.slice(2), value);
            } else if (key === "value") {
                element.value = value;
            } else if (value === true) {
                element.setAttribute(key, "");
                if (key in element) {
                    element[key] = true;
                }
            } else {
                element.setAttribute(key, String(value));
            }

        });

        (Array.isArray(children) ? children : [children])
            .flat()
            .forEach((child) => {
                if (child === null || child === undefined || child === false) {
                    return;
                }
                element.appendChild(
                    child instanceof Node ? child : document.createTextNode(String(child))
                );
            });

        return element;

    }



    /* ========================================================
       1-B. INSERCIÓN SEGURA
       append()/replaceChildren() nativos convierten null en
       el texto "null"; estos ayudantes ignoran los bloques
       condicionales vacíos (null, undefined o false).
       ======================================================== */

    function clean(children) {
        return children.flat().filter((c) => c !== null && c !== undefined && c !== false);
    }

    function mount(target, ...children) {
        target.append(...clean(children));
        return target;
    }

    function fill(target, ...children) {
        target.replaceChildren(...clean(children));
        return target;
    }

    /* ========================================================
       2. FORMATO
       ======================================================== */

    function normalize(value) {

        return String(value ?? "")
            .normalize("NFD")
            .replace(/[̀-ͯ]/g, "")
            .trim()
            .toLowerCase();

    }


    function initials(name) {

        const parts = String(name || "").trim().split(/\s+/).filter(Boolean);

        return parts.slice(0, 2).map((p) => p.charAt(0)).join("").toUpperCase() || "ED";

    }


    function parseDate(value) {

        if (!value) {
            return null;
        }

        if (value instanceof Date) {
            return Number.isNaN(value.getTime()) ? null : value;
        }

        const text = String(value);

        let date;

        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
            const [y, m, d] = text.split("-").map(Number);
            date = new Date(y, m - 1, d);
        } else {
            date = new Date(text);
        }

        return Number.isNaN(date.getTime()) ? null : date;

    }


    function date(value) {

        const d = parseDate(value);

        return d
            ? new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", year: "numeric" }).format(d)
            : "Sin fecha";

    }


    function dateTime(value) {

        const d = parseDate(value);

        return d
            ? new Intl.DateTimeFormat("es-MX", {
                day: "2-digit", month: "short", year: "numeric",
                hour: "2-digit", minute: "2-digit"
            }).format(d)
            : "Sin fecha";

    }


    function money(value) {

        return new Intl.NumberFormat("es-MX", {
            style: "currency",
            currency: "MXN"
        }).format(Number(value) || 0);

    }


    function number(value, decimals = 0) {

        return new Intl.NumberFormat("es-MX", {
            maximumFractionDigits: decimals
        }).format(Number(value) || 0);

    }


    function todayKey(base = new Date()) {

        return [
            base.getFullYear(),
            String(base.getMonth() + 1).padStart(2, "0"),
            String(base.getDate()).padStart(2, "0")
        ].join("-");

    }


    function fileSize(bytes) {

        if (!Number.isFinite(bytes)) {
            return "—";
        }

        if (bytes < 1024) {
            return `${bytes} B`;
        }

        if (bytes < 1024 * 1024) {
            return `${number(bytes / 1024, 1)} KB`;
        }

        return `${number(bytes / 1024 / 1024, 1)} MB`;

    }


    /* ========================================================
       3. BLOQUES DE PÁGINA
       ======================================================== */

    function header({ eyebrow, title, description, actions = [] }) {

        return el("div", { class: "module-header dashboard-header ui-header" }, [
            el("div", {}, [
                el("div", { class: "eyebrow", text: eyebrow || "" }),
                el("h1", { text: title }),
                description ? el("p", { class: "welcome-description", text: description }) : null
            ]),
            actions.length ? el("div", { class: "ui-header-actions" }, actions) : null
        ]);

    }


    function button(label, onclick, variant = "secondary", extra = {}) {

        return el("button", {
            type: "button",
            class: `button-${variant} ${extra.class || ""}`.trim(),
            onclick,
            disabled: extra.disabled,
            title: extra.title,
            dataset: extra.dataset
        }, label);

    }


    function smallButton(label, onclick, variant = "edit", extra = {}) {

        return el("button", {
            type: "button",
            class: `action-button action-${variant}`,
            onclick,
            disabled: extra.disabled,
            title: extra.title
        }, label);

    }


    const KPI_ICONS = {
        users: ["M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M2 21v-2a7 7 0 0 1 14 0v2"],
        calendar: ["M3 5h18v16H3z", "M8 3v4M16 3v4M3 10h18"],
        book: ["M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z", "M18 20H7a3 3 0 0 1 0-6h11"],
        clock: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", "M12 7v5l3 2"],
        money: ["M3 6h18v12H3z", "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6"],
        store: ["M4 9l1-5h14l1 5", "M4 9h16v11H4z", "M9 20v-6h6v6"],
        check: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", "M8 12l3 3 5-6"],
        alert: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", "M12 8v5M12 16v1"],
        mail: ["M3 5h18v14H3z", "M3 7l9 6 9-6"],
        star: ["M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"]
    };


    function icon(name) {

        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "1.7");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");

        (KPI_ICONS[name] || KPI_ICONS.star).forEach((d) => {
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", d);
            svg.appendChild(path);
        });

        return svg;

    }


    // items: [{ label, value, desc, color: "icon-blue", icon: "users" }]

    function kpis(items) {

        return el("section", { class: "dashboard-kpi-grid ui-kpi-grid" },
            items.map((item) => el("article", { class: "dashboard-kpi-card" }, [
                el("div", { class: "dashboard-kpi-header" }, [
                    el("span", { text: item.label }),
                    el("div", { class: `dashboard-kpi-icon ${item.color || "icon-blue"}` }, icon(item.icon))
                ]),
                el("strong", { class: "dashboard-kpi-value", text: item.value }),
                el("small", { text: item.desc || "" })
            ]))
        );

    }


    function card({ eyebrow, title, description, actions = [], body = [], className = "" }) {

        return el("section", { class: `content-card ui-card ${className}`.trim() }, [
            (eyebrow || title || actions.length)
                ? el("div", { class: "card-heading" }, [
                    el("div", {}, [
                        eyebrow ? el("div", { class: "eyebrow", text: eyebrow }) : null,
                        title ? el("h2", { text: title }) : null
                    ]),
                    actions.length ? el("div", { class: "ui-card-actions" }, actions) : null
                ])
                : null,
            description ? el("p", { class: "dashboard-card-description", text: description }) : null,
            el("div", { class: "ui-card-body" }, body)
        ]);

    }


    function empty(title, description, symbol = "○") {

        return el("div", { class: "dashboard-empty-state" }, [
            el("div", { class: "dashboard-empty-icon", text: symbol, "aria-hidden": "true" }),
            el("strong", { text: title }),
            description ? el("p", { text: description }) : null
        ]);

    }


    function notice(text, tone = "info") {

        return el("div", { class: `ui-notice ${tone}`, text });

    }


    /* tone: green | red | orange | blue | gray | purple | teal */

    function badge(text, tone = "gray") {

        return el("span", { class: `ui-badge tone-${tone}`, text });

    }


    function progress(percent, tone = "blue") {

        const value = Math.max(0, Math.min(100, Number(percent) || 0));

        return el("div", {
            class: "ui-progress",
            role: "progressbar",
            "aria-valuemin": "0",
            "aria-valuemax": "100",
            "aria-valuenow": value.toFixed(0)
        }, el("div", { class: `ui-progress-fill tone-${tone}`, style: `width:${value}%` }));

    }


    function grid(children, columns = 2) {

        return el("div", { class: `ui-grid ui-grid-${columns}` }, children);

    }


    /* ========================================================
       4. TABLAS
       ======================================================== */

    /*
       table({
         columns: [{ label, render: (row) => texto | nodo, className }],
         rows: [...],
         empty: "Texto cuando no hay registros"
       })
    */

    function table({ columns, rows, empty: emptyText = "Sin registros.", minWidth }) {

        const head = el("thead", {}, el("tr", {},
            columns.map((column) => el("th", { scope: "col", text: column.label }))
        ));

        const body = el("tbody");

        if (!rows.length) {

            body.appendChild(el("tr", {}, el("td", {
                class: "table-loading",
                colspan: String(columns.length)
            }, empty("Sin registros", emptyText, "≡"))));

        } else {

            rows.forEach((row) => {
                body.appendChild(el("tr", {}, columns.map((column) => {
                    const value = column.render(row);
                    return el("td", { class: column.className || "" },
                        value instanceof Node ? value : String(value ?? "—"));
                })));
            });

        }

        return el("div", { class: "table-container" },
            el("table", {
                class: "users-table ui-table",
                style: minWidth ? `min-width:${minWidth}px` : null
            }, [head, body])
        );

    }


    function actions(...buttons) {

        return el("div", { class: "table-actions ui-row-actions" }, buttons.filter(Boolean));

    }


    /* ========================================================
       5. PESTAÑAS
       ======================================================== */

    // items: [{ id, label, render: async (container) => {} }]

    function tabs(items, initial) {

        const bar = el("div", { class: "ui-tabs", role: "tablist" });

        const panel = el("div", { class: "ui-tab-panel", role: "tabpanel" });

        let current = null;

        async function show(id) {

            const item = items.find((entry) => entry.id === id) || items[0];

            current = item.id;

            bar.querySelectorAll("button").forEach((b) => {
                const active = b.dataset.tab === item.id;
                b.classList.toggle("active", active);
                b.setAttribute("aria-selected", String(active));
            });

            panel.replaceChildren(el("div", { class: "ui-loading", text: "Cargando..." }));

            try {
                const content = el("div");
                await item.render(content);
                if (current === item.id) {
                    panel.replaceChildren(content);
                }
            } catch (error) {
                console.error(error);
                panel.replaceChildren(notice(error.message || "No fue posible cargar la información.", "error"));
            }

        }

        items.forEach((item) => {
            bar.appendChild(el("button", {
                type: "button",
                role: "tab",
                class: "ui-tab",
                dataset: { tab: item.id },
                onclick: () => show(item.id)
            }, [item.label, item.count !== undefined ? el("span", { class: "ui-tab-count", text: item.count }) : null]));
        });

        const wrapper = el("div", { class: "ui-tabs-wrapper" }, [bar, panel]);

        wrapper.show = show;
        wrapper.reload = () => show(current);

        show(initial || items[0].id);

        return wrapper;

    }


    /* ========================================================
       6. VENTANA DE FORMULARIO
       ======================================================== */

    let dialog = null;

    function getDialog() {

        if (dialog) {
            return dialog;
        }

        dialog = el("dialog", { class: "module-dialog ui-dialog", "aria-labelledby": "ui-dialog-title" });

        dialog.addEventListener("cancel", (event) => {
            if (dialog.dataset.busy === "true") {
                event.preventDefault();
            }
        });

        dialog.addEventListener("click", (event) => {
            if (event.target !== dialog || dialog.dataset.busy === "true") {
                return;
            }
            const r = dialog.getBoundingClientRect();
            if (event.clientX < r.left || event.clientX > r.right ||
                event.clientY < r.top || event.clientY > r.bottom) {
                dialog.close();
            }
        });

        document.body.appendChild(dialog);

        return dialog;

    }


    function closeDialog() {

        if (dialog && dialog.open) {
            dialog.dataset.busy = "false";
            dialog.close();
        }

    }


    function dialogFrame({ eyebrow, title, wide, body, footer }) {

        const d = getDialog();

        d.classList.toggle("ui-dialog-wide", Boolean(wide));
        d.dataset.busy = "false";

        d.replaceChildren(
            el("div", { class: "module-dialog-header" }, [
                el("div", {}, [
                    el("div", { class: "eyebrow", text: eyebrow || "ESCUELA DIGITAL" }),
                    el("h2", { id: "ui-dialog-title", text: title })
                ]),
                el("button", {
                    type: "button",
                    class: "dialog-close-button",
                    "aria-label": "Cerrar",
                    onclick: () => { if (d.dataset.busy !== "true") d.close(); }
                }, "×")
            ]),
            ...[body, footer].filter(Boolean)
        );

        if (!d.open) {
            d.showModal();
        }

        return d;

    }


    function normalizeOptions(options) {

        return (options || []).map((option) => {
            return typeof option === "object"
                ? option
                : { value: option, label: option };
        });

    }


    function createField(field, value) {

        const id = `ui-field-${field.name}`;

        let input;

        if (field.type === "select") {

            input = el("select", { id, name: field.name, required: field.required },
                normalizeOptions(field.options).map((option) => el("option", {
                    value: String(option.value),
                    text: option.label
                }))
            );

            if (value !== undefined && value !== null) {
                input.value = String(value);
            }

        } else if (field.type === "textarea") {

            input = el("textarea", {
                id, name: field.name, rows: field.rows || 3,
                maxlength: field.maxlength || 2000,
                placeholder: field.placeholder,
                required: field.required
            });

            input.value = value ?? "";

        } else if (field.type === "checkbox") {

            input = el("input", { id, name: field.name, type: "checkbox" });

            input.checked = Boolean(value);

            return el("label", { class: "module-check ui-check-field" }, [input, el("span", { text: field.label })]);

        } else if (field.type === "checkboxes") {

            const selected = Array.isArray(value) ? value.map(String) : [];

            return el("fieldset", { class: "module-fieldset ui-field-full" }, [
                el("legend", { text: field.label }),
                el("div", { class: "module-check-grid" },
                    normalizeOptions(field.options).map((option) => {
                        const box = el("input", { type: "checkbox", name: field.name, value: String(option.value) });
                        box.checked = selected.includes(String(option.value));
                        return el("label", { class: "module-check" }, [box, el("span", { text: option.label })]);
                    })
                )
            ]);

        } else {

            input = el("input", {
                id,
                name: field.name,
                type: field.type || "text",
                required: field.required,
                min: field.min,
                max: field.max,
                step: field.step,
                maxlength: field.type === "file" ? null : field.maxlength || 200,
                placeholder: field.placeholder,
                accept: field.accept,
                autocomplete: field.type === "password" ? "new-password" : "off"
            });

            if (field.type !== "file" && value !== undefined && value !== null) {
                input.value = value;
            }

        }

        return el("div", { class: `form-group ${field.full ? "ui-field-full" : ""}`.trim() }, [
            el("label", { for: id }, [
                field.label,
                field.required ? el("span", { class: "required-mark", text: " *" }) : null
            ]),
            input,
            field.help ? el("small", { text: field.help }) : null
        ]);

    }


    function readFields(form, fields) {

        const values = {};

        fields.forEach((field) => {

            if (field.type === "checkboxes") {
                values[field.name] = [...form.querySelectorAll(`input[name="${field.name}"]:checked`)]
                    .map((input) => input.value);
                return;
            }

            const input = form.elements[field.name];

            if (!input) {
                return;
            }

            if (field.type === "checkbox") {
                values[field.name] = input.checked;
            } else if (field.type === "file") {
                values[field.name] = input.files && input.files[0] ? input.files[0] : null;
            } else if (field.type === "number") {
                values[field.name] = input.value === "" ? null : Number(input.value);
            } else {
                values[field.name] = typeof input.value === "string" ? input.value.trim() : input.value;
            }

            if (field.required && (values[field.name] === "" || values[field.name] === null)) {
                throw new Error(`El campo «${field.label}» es obligatorio.`);
            }

            if (field.type === "number" && values[field.name] !== null) {
                if (!Number.isFinite(values[field.name])) {
                    throw new Error(`«${field.label}» debe ser un número.`);
                }
                if (field.min !== undefined && values[field.name] < Number(field.min)) {
                    throw new Error(`«${field.label}» no puede ser menor que ${field.min}.`);
                }
                if (field.max !== undefined && values[field.name] > Number(field.max)) {
                    throw new Error(`«${field.label}» no puede ser mayor que ${field.max}.`);
                }
            }

            if (field.type === "email" && values[field.name] &&
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values[field.name])) {
                throw new Error(`«${field.label}» no es un correo válido.`);
            }

        });

        return values;

    }


    /*
       form({ title, eyebrow, fields, values, submitLabel, intro, wide,
              onSubmit: async (values) => {} })
       onSubmit puede lanzar un Error para mostrar un mensaje.
       Devuelve una promesa que se resuelve con true al guardar.
    */

    function form({ title, eyebrow, fields, values = {}, submitLabel = "Guardar", intro, wide, onSubmit }) {

        return new Promise((resolve) => {

            const message = el("p", { class: "form-message", role: "alert" });

            const formElement = el("form", { novalidate: true }, [
                el("div", { class: "module-dialog-body" }, [
                    intro ? notice(intro, "info") : null,
                    el("div", { class: "form-grid ui-form-grid" },
                        fields.map((field) => createField(field, values[field.name]))),
                    message
                ]),
                el("div", { class: "module-dialog-footer" }, [
                    el("button", { type: "button", class: "button-secondary", onclick: () => closeDialog() }, "Cancelar"),
                    el("button", { type: "submit", class: "button-primary" }, submitLabel)
                ])
            ]);

            let saved = false;

            const d = dialogFrame({ eyebrow, title, wide, body: formElement, footer: null });

            d.addEventListener("close", () => resolve(saved), { once: true });

            formElement.addEventListener("submit", async (event) => {

                event.preventDefault();

                if (d.dataset.busy === "true") {
                    return;
                }

                message.textContent = "";
                message.className = "form-message";

                let data;

                try {
                    data = readFields(formElement, fields);
                } catch (error) {
                    message.textContent = error.message;
                    message.className = "form-message error";
                    return;
                }

                d.dataset.busy = "true";

                const controls = formElement.querySelectorAll("input, select, textarea, button");

                controls.forEach((c) => { c.disabled = true; });

                try {

                    await onSubmit(data);

                    saved = true;
                    closeDialog();

                } catch (error) {

                    // Errores de validación: se muestran en el formulario.
                    console.warn(error.message);
                    message.textContent = error.message || "No fue posible guardar.";
                    message.className = "form-message error";

                } finally {

                    d.dataset.busy = "false";
                    controls.forEach((c) => { c.disabled = false; });

                }

            });

            const first = formElement.querySelector("input:not([type=checkbox]), select, textarea");

            if (first) {
                first.focus();
            }

        });

    }


    /* ========================================================
       7. CONFIRMACIÓN Y DETALLE
       ======================================================== */

    function confirm({ title, message, detail, confirmLabel = "Confirmar", danger = false }) {

        return new Promise((resolve) => {

            let accepted = false;

            const d = dialogFrame({
                eyebrow: "CONFIRMACIÓN",
                title,
                body: el("div", { class: "module-dialog-body" }, [
                    el("p", { text: message }),
                    detail ? el("p", { class: "dialog-secondary-text", text: detail }) : null
                ]),
                footer: el("div", { class: "module-dialog-footer" }, [
                    el("button", { type: "button", class: "button-secondary", onclick: () => closeDialog() }, "Cancelar"),
                    el("button", {
                        type: "button",
                        class: danger ? "button-danger" : "button-primary",
                        onclick: () => { accepted = true; closeDialog(); }
                    }, confirmLabel)
                ])
            });

            d.addEventListener("close", () => resolve(accepted), { once: true });

        });

    }


    // Ventana informativa con contenido libre.

    function show({ title, eyebrow, content, wide, footer }) {

        return new Promise((resolve) => {

            const d = dialogFrame({
                eyebrow,
                title,
                wide,
                body: el("div", { class: "module-dialog-body" }, content),
                footer: el("div", { class: "module-dialog-footer" }, footer || [
                    el("button", { type: "button", class: "button-primary", onclick: () => closeDialog() }, "Cerrar")
                ])
            });

            d.addEventListener("close", () => resolve(), { once: true });

        });

    }


    function details(pairs) {

        return el("dl", { class: "profile-details" },
            pairs.filter(Boolean).map(([label, value]) => el("div", {}, [
                el("dt", { text: label }),
                el("dd", {}, value instanceof Node ? value : String(value ?? "—"))
            ]))
        );

    }


    /* ========================================================
       8. FILTROS
       ======================================================== */

    // controls: [{ type: "search"|"select"|"date", label, options, onchange }]

    function filters(controls) {

        return el("div", { class: "user-filters ui-filters" }, controls.map((control, index) => {

            const id = `ui-filter-${Date.now().toString(36)}-${index}`;

            let input;

            if (control.type === "select") {
                input = el("select", { id }, normalizeOptions(control.options).map((o) =>
                    el("option", { value: String(o.value), text: o.label })));
                if (control.value !== undefined) input.value = String(control.value);
                input.addEventListener("change", () => control.onchange(input.value));
            } else {
                input = el("input", {
                    id,
                    type: control.type || "search",
                    placeholder: control.placeholder,
                    autocomplete: "off"
                });
                if (control.value !== undefined) input.value = control.value;
                input.addEventListener(control.type === "date" ? "change" : "input", () => control.onchange(input.value));
            }

            return el("div", { class: control.type === "search" ? "search-container" : "filter-container" }, [
                el("label", { for: id, text: control.label }),
                input
            ]);

        }));

    }


    /* ========================================================
       9. CUADRÍCULA SEMANAL
       ======================================================== */

    const DAYS = [
        { id: 1, label: "Lunes", short: "Lun" },
        { id: 2, label: "Martes", short: "Mar" },
        { id: 3, label: "Miércoles", short: "Mié" },
        { id: 4, label: "Jueves", short: "Jue" },
        { id: 5, label: "Viernes", short: "Vie" }
    ];

    const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

    function hourLabel(hour) {
        return `${String(hour).padStart(2, "0")}:00–${String(hour + 1).padStart(2, "0")}:00`;
    }

    function blockKey(day, hour) {
        return `${day}-${hour}`;
    }

    /*
       weekGrid({
         cell: (dia, hora) => ({ className, content: [nodos|texto], title, onclick })
       })
    */

    function weekGrid({ cell }) {

        const gridElement = el("div", { class: "ui-week-grid", role: "grid" });

        gridElement.appendChild(el("div", { class: "ui-week-corner" }));

        DAYS.forEach((day) => {
            gridElement.appendChild(el("div", { class: "ui-week-day", role: "columnheader" }, [
                el("span", { class: "ui-week-day-long", text: day.label }),
                el("span", { class: "ui-week-day-short", text: day.short })
            ]));
        });

        HOURS.forEach((hour) => {

            gridElement.appendChild(el("div", { class: "ui-week-hour", text: `${String(hour).padStart(2, "0")}:00` }));

            DAYS.forEach((day) => {

                const config = cell(day.id, hour) || {};

                const interactive = typeof config.onclick === "function";

                gridElement.appendChild(el(interactive ? "button" : "div", {
                    type: interactive ? "button" : null,
                    class: `ui-week-cell ${config.className || ""}`.trim(),
                    title: config.title || `${day.label} ${hourLabel(hour)}`,
                    "aria-label": config.title || `${day.label} ${hourLabel(hour)}`,
                    onclick: interactive ? () => config.onclick(day.id, hour) : null,
                    role: "gridcell"
                }, config.content || []));

            });

        });

        return el("div", { class: "ui-week-wrapper" }, gridElement);

    }


    function legend(items) {

        return el("div", { class: "ui-legend" }, items.map(([className, label]) =>
            el("span", { class: "ui-legend-item" }, [el("span", { class: `ui-legend-swatch ${className}` }), label])
        ));

    }


    /* ========================================================
       10. ARCHIVOS
       ======================================================== */

    function download(blob, filename) {

        const url = URL.createObjectURL(blob);

        const link = el("a", { href: url, download: filename });

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1500);

    }


    /* ========================================================
       11. INTERFAZ PÚBLICA
       ======================================================== */

    window.EscuelaUI = Object.freeze({
        el,
        mount,
        fill,
        normalize,
        initials,
        parseDate,
        date,
        dateTime,
        money,
        number,
        todayKey,
        fileSize,
        header,
        button,
        smallButton,
        icon,
        kpis,
        card,
        empty,
        notice,
        badge,
        progress,
        grid,
        table,
        actions,
        tabs,
        form,
        confirm,
        show,
        details,
        closeDialog,
        filters,
        DAYS,
        HOURS,
        hourLabel,
        blockKey,
        weekGrid,
        legend,
        download
    });


})();
