
/* ============================================================
   ESCUELA DIGITAL
   BASE DE DATOS LOCAL
   Versión 2

   Almacenamiento mediante IndexedDB.
   Sin usuarios ni registros ficticios automáticos.
   ============================================================ */

(function () {

    "use strict";

    const DB_NAME = "EscuelaDigitalDB";
    const DB_VERSION = 2;

    let connection = null;
    let openingPromise = null;


    /* ========================================================
       1. APERTURA DE LA BASE DE DATOS
       ======================================================== */

    function open() {

        if (connection) {
            return Promise.resolve(connection);
        }

        if (openingPromise) {
            return openingPromise;
        }

        openingPromise = new Promise((resolve, reject) => {

            if (!window.indexedDB) {
                reject(new Error(
                    "IndexedDB no está disponible en este navegador."
                ));
                return;
            }

            const request = indexedDB.open(
                DB_NAME,
                DB_VERSION
            );


            /* =================================================
               2. CREACIÓN Y ACTUALIZACIÓN DE ALMACENAMIENTOS
               ================================================= */

            request.onupgradeneeded = function (event) {

                const db = event.target.result;
                const transaction = event.target.transaction;

                // USUARIOS

                if (!db.objectStoreNames.contains("usuarios")) {

                    const usuarios = db.createObjectStore(
                        "usuarios",
                        {
                            keyPath: "id",
                            autoIncrement: true
                        }
                    );

                    usuarios.createIndex(
                        "correo",
                        "correo",
                        { unique: true }
                    );

                    usuarios.createIndex(
                        "rol",
                        "rol",
                        { unique: false }
                    );

                    usuarios.createIndex(
                        "nombre",
                        "nombre",
                        { unique: false }
                    );

                }


                // AVISOS

                if (!db.objectStoreNames.contains("avisos")) {

                    const avisos = db.createObjectStore(
                        "avisos",
                        {
                            keyPath: "id",
                            autoIncrement: true
                        }
                    );

                    avisos.createIndex(
                        "categoria",
                        "categoria",
                        { unique: false }
                    );

                    avisos.createIndex(
                        "fecha",
                        "fecha",
                        { unique: false }
                    );

                }


                // CONFIGURACIÓN

                if (!db.objectStoreNames.contains("configuracion")) {

                    db.createObjectStore(
                        "configuracion",
                        {
                            keyPath: "clave"
                        }
                    );

                }


                // AUDITORÍA

                if (!db.objectStoreNames.contains("auditoria")) {

                    const auditoria = db.createObjectStore(
                        "auditoria",
                        {
                            keyPath: "id",
                            autoIncrement: true
                        }
                    );

                    auditoria.createIndex(
                        "fecha",
                        "fecha",
                        { unique: false }
                    );

                    auditoria.createIndex(
                        "accion",
                        "accion",
                        { unique: false }
                    );

                }


                // EVENTOS DEL CALENDARIO

                if (!db.objectStoreNames.contains("eventos")) {

                    const eventos = db.createObjectStore(
                        "eventos",
                        {
                            keyPath: "id",
                            autoIncrement: true
                        }
                    );

                    eventos.createIndex(
                        "fechaInicio",
                        "fechaInicio",
                        { unique: false }
                    );

                    eventos.createIndex(
                        "categoria",
                        "categoria",
                        { unique: false }
                    );

                }


                /* =============================================
                   3. MIGRACIÓN DE DATOS DE PRUEBA ANTERIORES
                   ============================================= */

                if (event.oldVersion < 2) {

                    const demoEmails = [
                        "coordinacion@uni-demo.edu.mx",
                        "vinculacion@uni-demo.edu.mx",
                        "administracion@uni-demo.edu.mx",
                        "docente@uni-demo.edu.mx",
                        "alumno@uni-demo.edu.mx"
                    ];

                    const demoNoticeTitles = [
                        "Bienvenido a Escuela Digital",
                        "Próxima etapa de desarrollo"
                    ];


                    // Eliminar únicamente los usuarios
                    // ficticios que insertaba la versión anterior.

                    if (db.objectStoreNames.contains("usuarios")) {

                        const store = transaction.objectStore("usuarios");

                        const cursorRequest = store.openCursor();

                        cursorRequest.onsuccess = function (e) {

                            const cursor = e.target.result;

                            if (!cursor) return;

                            if (demoEmails.includes(cursor.value.correo)) {
                                cursor.delete();
                            }

                            cursor.continue();

                        };

                    }


                    // Eliminar los avisos iniciales ficticios.

                    if (db.objectStoreNames.contains("avisos")) {

                        const store = transaction.objectStore("avisos");

                        const cursorRequest = store.openCursor();

                        cursorRequest.onsuccess = function (e) {

                            const cursor = e.target.result;

                            if (!cursor) return;

                            if (
                                demoNoticeTitles.includes(
                                    cursor.value.titulo
                                )
                            ) {
                                cursor.delete();
                            }

                            cursor.continue();

                        };

                    }

                }

            };


            /* =================================================
               4. CONEXIÓN EXITOSA
               ================================================= */

            request.onsuccess = function () {

                connection = request.result;

                connection.onversionchange = function () {

                    connection.close();
                    connection = null;

                };

                resolve(connection);

            };


            /* =================================================
               5. ERRORES
               ================================================= */

            request.onerror = function () {

                reject(
                    request.error ||
                    new Error("No fue posible abrir la base de datos.")
                );

            };


            request.onblocked = function () {

                reject(
                    new Error(
                        "La actualización está bloqueada. " +
                        "Cierra las otras pestañas de Escuela Digital."
                    )
                );

            };

        }).finally(function () {

            openingPromise = null;

        });

        return openingPromise;

    }


    /* ========================================================
       6. MOTOR DE CONSULTAS
       ======================================================== */

    function runRequest(storeName, mode, operation) {

        return new Promise((resolve, reject) => {

            if (!connection) {

                reject(new Error(
                    "La base de datos no está conectada."
                ));

                return;

            }

            let transaction;

            let request;

            let result;


            try {

                transaction = connection.transaction(
                    storeName,
                    mode
                );

                const store = transaction.objectStore(storeName);

                request = operation(store);

            } catch (error) {

                reject(error);
                return;

            }


            request.onsuccess = function () {

                result = request.result;

            };


            request.onerror = function () {

                reject(
                    request.error ||
                    new Error("Error al ejecutar la consulta.")
                );

            };


            transaction.oncomplete = function () {

                resolve(result);

            };


            transaction.onerror = function () {

                reject(
                    transaction.error ||
                    new Error("Error durante la transacción.")
                );

            };


            transaction.onabort = function () {

                reject(
                    transaction.error ||
                    new Error("La operación fue cancelada.")
                );

            };

        });

    }


    /* ========================================================
       7. OPERACIONES GENERALES
       ======================================================== */

    function getAll(storeName) {

        return runRequest(
            storeName,
            "readonly",
            store => store.getAll()
        );

    }


    function getById(storeName, id) {

        return runRequest(
            storeName,
            "readonly",
            store => store.get(id)
        );

    }


    function countRecords(storeName) {

        return runRequest(
            storeName,
            "readonly",
            store => store.count()
        );

    }


    function addRecord(storeName, data) {

        return runRequest(
            storeName,
            "readwrite",
            store => store.add(data)
        );

    }


    function updateRecord(storeName, data) {

        return runRequest(
            storeName,
            "readwrite",
            store => store.put(data)
        );

    }


    function deleteRecord(storeName, id) {

        return runRequest(
            storeName,
            "readwrite",
            store => store.delete(id)
        );

    }


    function getByIndex(storeName, indexName, value) {

        return runRequest(
            storeName,
            "readonly",
            store => store.index(indexName).get(value)
        );

    }


    /* ========================================================
       8. USUARIOS
       ======================================================== */

    const Usuarios = {

        getAll: function () {
            return getAll("usuarios");
        },

        getById: function (id) {
            return getById("usuarios", id);
        },

        getByEmail: function (email) {
            return getByIndex("usuarios", "correo", email);
        },

        count: function () {
            return countRecords("usuarios");
        },

        add: function (user) {
            return addRecord("usuarios", user);
        },

        update: function (user) {
            return updateRecord("usuarios", user);
        },

        delete: function (id) {
            return deleteRecord("usuarios", id);
        }

    };


    /* ========================================================
       9. AVISOS
       ======================================================== */

    const Avisos = {

        getAll: function () {
            return getAll("avisos");
        },

        getById: function (id) {
            return getById("avisos", id);
        },

        count: function () {
            return countRecords("avisos");
        },

        add: function (notice) {
            return addRecord("avisos", notice);
        },

        update: function (notice) {
            return updateRecord("avisos", notice);
        },

        delete: function (id) {
            return deleteRecord("avisos", id);
        }

    };


    /* ========================================================
       10. EVENTOS
       ======================================================== */

    const Eventos = {

        getAll: function () {
            return getAll("eventos");
        },

        getById: function (id) {
            return getById("eventos", id);
        },

        add: function (event) {
            return addRecord("eventos", event);
        },

        update: function (event) {
            return updateRecord("eventos", event);
        },

        delete: function (id) {
            return deleteRecord("eventos", id);
        }

    };


    /* ========================================================
       11. CONFIGURACIÓN
       ======================================================== */

    const Configuracion = {

        get: function (key) {
            return getById("configuracion", key);
        },

        save: function (setting) {
            return updateRecord("configuracion", setting);
        }

    };


    /* ========================================================
       12. AUDITORÍA
       ======================================================== */

    const Auditoria = {

        getAll: function () {
            return getAll("auditoria");
        },

        add: function (entry) {

            const record = {
                ...entry,
                fecha: new Date().toISOString()
            };

            return addRecord("auditoria", record);

        }

    };


    /* ========================================================
       13. INTERFAZ PÚBLICA
       ======================================================== */

    window.EscuelaDB = {

        open: open,

        usuarios: Usuarios,

        avisos: Avisos,

        eventos: Eventos,

        configuracion: Configuracion,

        auditoria: Auditoria

    };


})();
