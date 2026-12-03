
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: academico-db.js
   BASE DE DATOS DE LOS MÓDULOS OPERATIVOS

   Segunda base IndexedDB ("EscuelaDigitalAcademicoDB") para
   horarios, actividades, calificaciones, tutorías, servicio
   social, tiendas, pedidos, cartera virtual, fondos,
   permisos y correos simulados.

   Se mantiene separada de database.js para no modificar
   la base institucional (usuarios, avisos, eventos,
   configuración y auditoría).
   ============================================================ */

(function () {

    "use strict";

    const DB_NAME = "EscuelaDigitalAcademicoDB";
    const DB_VERSION = 1;


    /* ========================================================
       1. DEFINICIÓN DE ALMACENES
       ======================================================== */

    const STORES = {

        // Perfil complementario de alumnos y docentes.
        // { usuarioId, grupoId, carrera, semestre, cuotaTutoria,
        //   metaServicio, estatusTitulacion, telefono,
        //   correoNotificaciones, ofreceTutoria, materiasTutoria }
        perfiles: { keyPath: "usuarioId", indexes: [] },

        // Permisos por módulo de Vinculación y Administración.
        // { usuarioId, modulos: [] }
        permisos: { keyPath: "usuarioId", indexes: [] },

        materias: { keyPath: "id", auto: true, indexes: [] },
        aulas: { keyPath: "id", auto: true, indexes: [] },
        grupos: { keyPath: "id", auto: true, indexes: [] },

        // { docenteId, bloques: ["1-7", "1-8", ...] }
        disponibilidad: { keyPath: "docenteId", indexes: [] },

        // { docenteId, materiaId, aulaId, grupoId, dia, hora, publicado }
        horarios: { keyPath: "id", auto: true, indexes: ["docenteId", "grupoId"] },

        // { docenteId, materiaId, grupoId, titulo, descripcion,
        //   tipo, fechaLimite, rubrica, valor }
        actividades: { keyPath: "id", auto: true, indexes: ["docenteId", "grupoId"] },

        // { actividadId, alumnoId, archivo (Blob), archivoNombre,
        //   archivoTipo, archivoTamano, comentario, fecha }
        entregas: { keyPath: "id", auto: true, indexes: ["actividadId", "alumnoId"] },

        // { alumnoId, docenteId, materiaId, grupoId, evaluacion,
        //   calificacion, comentario, fecha }
        calificaciones: { keyPath: "id", auto: true, indexes: ["alumnoId"] },

        // { alumnoId, tutorId, tutorRol, fecha, hora, tema,
        //   estado, horas, validada }
        tutorias: { keyPath: "id", auto: true, indexes: ["alumnoId", "tutorId"] },

        // { alumnoId, mes, horas, descripcion, estado, observaciones }
        reportesServicio: { keyPath: "id", auto: true, indexes: ["alumnoId"] },

        // { alumnoId, titulo, descripcion, integrantes, estado, avance }
        proyectos: { keyPath: "id", auto: true, indexes: ["alumnoId"] },

        // { alumnoId, nombre, descripcion, categoria, horario,
        //   estado: pendiente|activa|rechazada|suspendida, motivo }
        tiendas: { keyPath: "id", auto: true, indexes: ["alumnoId"] },

        // { tiendaId, nombre, descripcion, precio, stock, activo }
        productos: { keyPath: "id", auto: true, indexes: ["tiendaId"] },

        // { tiendaId, compradorId, items, total, horaRecoleccion,
        //   estado, fecha }
        pedidos: { keyPath: "id", auto: true, indexes: ["tiendaId", "compradorId"] },

        // { usuarioId, saldo }
        carteras: { keyPath: "usuarioId", indexes: [] },

        // { usuarioId, tipo, monto, saldoFinal, referencia, fecha }
        movimientosCartera: { keyPath: "id", auto: true, indexes: ["usuarioId"] },

        // { tipo: ingreso|egreso, concepto, monto, actividad, fecha }
        fondos: { keyPath: "id", auto: true, indexes: [] },

        // { actividad, monto, descripcion }
        presupuestos: { keyPath: "id", auto: true, indexes: [] },

        // Correos simulados.
        // { usuarioId, correo, asunto, cuerpo, tipo, fecha, leida }
        notificaciones: { keyPath: "id", auto: true, indexes: ["usuarioId"] }

    };


    let connection = null;
    let opening = null;


    /* ========================================================
       2. APERTURA
       ======================================================== */

    function open() {

        if (connection) {
            return Promise.resolve(connection);
        }

        if (opening) {
            return opening;
        }

        opening = new Promise((resolve, reject) => {

            if (!window.indexedDB) {
                reject(new Error("IndexedDB no está disponible."));
                return;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = function (event) {

                const db = event.target.result;

                Object.entries(STORES).forEach(([name, config]) => {

                    if (db.objectStoreNames.contains(name)) {
                        return;
                    }

                    const store = db.createObjectStore(name, {
                        keyPath: config.keyPath,
                        autoIncrement: Boolean(config.auto)
                    });

                    config.indexes.forEach((index) => {
                        store.createIndex(index, index, { unique: false });
                    });

                });

            };

            request.onsuccess = function () {

                connection = request.result;

                connection.onversionchange = function () {
                    connection.close();
                    connection = null;
                };

                resolve(connection);

            };

            request.onerror = function () {
                reject(request.error || new Error("No se pudo abrir la base académica."));
            };

            request.onblocked = function () {
                reject(new Error(
                    "La base académica está bloqueada. Cierra otras pestañas de Escuela Digital."
                ));
            };

        }).finally(() => {
            opening = null;
        });

        return opening;

    }


    /* ========================================================
       3. MOTOR DE TRANSACCIONES
       ======================================================== */

    function promisify(request) {

        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

    }


    /*
       Ejecuta varias operaciones en una sola transacción.
       fn recibe un objeto con los almacenes solicitados y
       solo debe esperar (await) solicitudes de IndexedDB.
       Si fn lanza un error, la transacción se cancela.
    */

    async function transaction(storeNames, mode, fn) {

        const db = await open();

        return new Promise((resolve, reject) => {

            let result;
            let failed = false;

            const tx = db.transaction(storeNames, mode);

            const stores = {};

            storeNames.forEach((name) => {
                stores[name] = tx.objectStore(name);
            });

            tx.oncomplete = () => {
                if (!failed) {
                    resolve(result);
                }
            };

            tx.onerror = () => {
                if (!failed) {
                    failed = true;
                    reject(tx.error || new Error("Error en la transacción."));
                }
            };

            tx.onabort = () => {
                if (!failed) {
                    failed = true;
                    reject(tx.error || new Error("La operación fue cancelada."));
                }
            };

            Promise.resolve()
                .then(() => fn(stores, promisify))
                .then((value) => {
                    result = value;
                })
                .catch((error) => {
                    failed = true;
                    try {
                        tx.abort();
                    } catch (abortError) {
                        // La transacción ya había terminado.
                    }
                    reject(error);
                });

        });

    }


    /* ========================================================
       4. OPERACIONES GENERALES
       ======================================================== */

    function getAll(store) {
        return transaction([store], "readonly", (s, p) => p(s[store].getAll()));
    }

    function get(store, key) {
        return transaction([store], "readonly", (s, p) => p(s[store].get(key)));
    }

    function add(store, record) {
        return transaction([store], "readwrite", (s, p) => p(s[store].add(record)));
    }

    function put(store, record) {
        return transaction([store], "readwrite", (s, p) => p(s[store].put(record)));
    }

    function remove(store, key) {
        return transaction([store], "readwrite", (s, p) => p(s[store].delete(key)));
    }

    function getByIndex(store, index, value) {
        return transaction([store], "readonly", (s, p) => p(s[store].index(index).getAll(value)));
    }

    async function where(store, predicate) {
        return (await getAll(store)).filter(predicate);
    }


    /* ========================================================
       5. PERFILES
       ======================================================== */

    async function getPerfil(usuarioId) {

        return (await get("perfiles", usuarioId)) || { usuarioId };

    }


    async function savePerfil(usuarioId, changes) {

        const current = await getPerfil(usuarioId);

        const record = {
            ...current,
            ...changes,
            usuarioId,
            actualizadoEn: new Date().toISOString()
        };

        await put("perfiles", record);

        return record;

    }


    /* ========================================================
       6. CARTERA VIRTUAL
       ======================================================== */

    function roundMoney(value) {

        return Math.round(Number(value) * 100) / 100;

    }


    async function getSaldo(usuarioId) {

        const cartera = await get("carteras", usuarioId);

        return cartera ? roundMoney(cartera.saldo) : 0;

    }


    // Recarga o ajuste de saldo (monto positivo o negativo).

    function moverSaldo(usuarioId, monto, tipo, referencia) {

        return transaction(
            ["carteras", "movimientosCartera"],
            "readwrite",
            async (s, p) => {

                const cartera = (await p(s.carteras.get(usuarioId))) ||
                    { usuarioId, saldo: 0 };

                const saldoFinal = roundMoney(cartera.saldo + Number(monto));

                if (saldoFinal < 0) {
                    throw new Error("Saldo insuficiente.");
                }

                await p(s.carteras.put({ usuarioId, saldo: saldoFinal }));

                await p(s.movimientosCartera.add({
                    usuarioId,
                    tipo,
                    monto: roundMoney(monto),
                    saldoFinal,
                    referencia: referencia || "",
                    fecha: new Date().toISOString()
                }));

                return saldoFinal;

            }
        );

    }


    /* ========================================================
       7. PEDIDOS (operación atómica)

       Verifica existencias y saldo, descuenta inventario,
       cobra al comprador, abona a la tienda y registra
       el pedido. Si algo falla, no se guarda nada.
       ======================================================== */

    function crearPedido({ compradorId, tiendaId, items, horaRecoleccion, notas }) {

        return transaction(
            ["tiendas", "productos", "pedidos", "carteras", "movimientosCartera"],
            "readwrite",
            async (s, p) => {

                const tienda = await p(s.tiendas.get(tiendaId));

                if (!tienda || tienda.estado !== "activa") {
                    throw new Error("La tienda no está disponible.");
                }

                if (tienda.alumnoId === compradorId) {
                    throw new Error("No puedes comprar en tu propia tienda.");
                }

                const detalle = [];
                let total = 0;

                for (const item of items) {

                    const producto = await p(s.productos.get(item.productoId));

                    const cantidad = Math.floor(Number(item.cantidad));

                    if (
                        !producto ||
                        producto.tiendaId !== tiendaId ||
                        producto.activo === false
                    ) {
                        throw new Error("Un producto ya no está disponible.");
                    }

                    if (!(cantidad > 0) || cantidad > producto.stock) {
                        throw new Error(`Existencias insuficientes de «${producto.nombre}».`);
                    }

                    producto.stock -= cantidad;

                    await p(s.productos.put(producto));

                    detalle.push({
                        productoId: producto.id,
                        nombre: producto.nombre,
                        precio: roundMoney(producto.precio),
                        cantidad
                    });

                    total += producto.precio * cantidad;

                }

                total = roundMoney(total);

                if (!detalle.length || total <= 0) {
                    throw new Error("El carrito está vacío.");
                }

                const comprador = (await p(s.carteras.get(compradorId))) ||
                    { usuarioId: compradorId, saldo: 0 };

                if (comprador.saldo < total) {
                    throw new Error("Saldo insuficiente en tu cartera virtual.");
                }

                const vendedor = (await p(s.carteras.get(tienda.alumnoId))) ||
                    { usuarioId: tienda.alumnoId, saldo: 0 };

                const now = new Date().toISOString();

                const pedidoId = await p(s.pedidos.add({
                    tiendaId,
                    tiendaNombre: tienda.nombre,
                    compradorId,
                    items: detalle,
                    total,
                    horaRecoleccion,
                    notas: notas || "",
                    estado: "pagado",
                    fecha: now
                }));

                comprador.saldo = roundMoney(comprador.saldo - total);
                vendedor.saldo = roundMoney(vendedor.saldo + total);

                await p(s.carteras.put(comprador));
                await p(s.carteras.put(vendedor));

                await p(s.movimientosCartera.add({
                    usuarioId: compradorId,
                    tipo: "compra",
                    monto: -total,
                    saldoFinal: comprador.saldo,
                    referencia: `Pedido #${pedidoId} · ${tienda.nombre}`,
                    fecha: now
                }));

                await p(s.movimientosCartera.add({
                    usuarioId: tienda.alumnoId,
                    tipo: "venta",
                    monto: total,
                    saldoFinal: vendedor.saldo,
                    referencia: `Pedido #${pedidoId}`,
                    fecha: now
                }));

                return { pedidoId, total, tienda };

            }
        );

    }


    // Cancela un pedido pagado: devuelve saldo e inventario.

    function cancelarPedido(pedidoId) {

        return transaction(
            ["pedidos", "productos", "carteras", "movimientosCartera", "tiendas"],
            "readwrite",
            async (s, p) => {

                const pedido = await p(s.pedidos.get(pedidoId));

                if (!pedido || !["pagado", "preparando"].includes(pedido.estado)) {
                    throw new Error("El pedido ya no se puede cancelar.");
                }

                const tienda = await p(s.tiendas.get(pedido.tiendaId));

                const vendedor = (await p(s.carteras.get(tienda.alumnoId))) ||
                    { usuarioId: tienda.alumnoId, saldo: 0 };

                const comprador = (await p(s.carteras.get(pedido.compradorId))) ||
                    { usuarioId: pedido.compradorId, saldo: 0 };

                if (vendedor.saldo < pedido.total) {
                    throw new Error("La tienda no tiene saldo suficiente para el reembolso.");
                }

                for (const item of pedido.items) {
                    const producto = await p(s.productos.get(item.productoId));
                    if (producto) {
                        producto.stock += item.cantidad;
                        await p(s.productos.put(producto));
                    }
                }

                const now = new Date().toISOString();

                vendedor.saldo = roundMoney(vendedor.saldo - pedido.total);
                comprador.saldo = roundMoney(comprador.saldo + pedido.total);

                await p(s.carteras.put(vendedor));
                await p(s.carteras.put(comprador));

                await p(s.movimientosCartera.add({
                    usuarioId: pedido.compradorId,
                    tipo: "reembolso",
                    monto: pedido.total,
                    saldoFinal: comprador.saldo,
                    referencia: `Pedido #${pedido.id} cancelado`,
                    fecha: now
                }));

                await p(s.movimientosCartera.add({
                    usuarioId: tienda.alumnoId,
                    tipo: "reembolso",
                    monto: -pedido.total,
                    saldoFinal: vendedor.saldo,
                    referencia: `Pedido #${pedido.id} cancelado`,
                    fecha: now
                }));

                pedido.estado = "cancelado";
                pedido.actualizadoEn = now;

                await p(s.pedidos.put(pedido));

                return pedido;

            }
        );

    }


    /* ========================================================
       8. CORREOS SIMULADOS

       Punto único de notificación. En un despliegue con
       servidor (PHP + PHPMailer) aquí se enviaría el correo.
       ======================================================== */

    async function notify(usuario, asunto, cuerpo, tipo = "general") {

        if (!usuario || !usuario.id) {
            return null;
        }

        try {

            const perfil = await getPerfil(usuario.id);

            return await add("notificaciones", {
                usuarioId: usuario.id,
                correo: perfil.correoNotificaciones || usuario.correo || "",
                asunto: String(asunto),
                cuerpo: String(cuerpo),
                tipo,
                fecha: new Date().toISOString(),
                leida: false
            });

        } catch (error) {

            console.warn("No se pudo registrar la notificación:", error);

            return null;

        }

    }


    async function notifyMany(usuarios, asunto, cuerpo, tipo) {

        for (const usuario of usuarios) {
            await notify(usuario, asunto, cuerpo, tipo);
        }

    }


    /* ========================================================
       9. INTERFAZ PÚBLICA
       ======================================================== */

    window.EscuelaData = Object.freeze({
        open,
        stores: Object.keys(STORES),
        transaction,
        getAll,
        get,
        add,
        put,
        remove,
        getByIndex,
        where,
        getPerfil,
        savePerfil,
        getSaldo,
        moverSaldo,
        crearPedido,
        cancelarPedido,
        notify,
        notifyMany,
        roundMoney
    });


})();
