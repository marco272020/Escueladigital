
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: auth.js
   SISTEMA DE AUTENTICACIÓN LOCAL

   Utiliza Web Crypto API e IndexedDB.

   IMPORTANTE:
   Este sistema proporciona autenticación funcional local.
   No sustituye la seguridad de un servidor institucional.
   ============================================================ */

(function () {

    "use strict";

    /* ========================================================
       1. CONFIGURACIÓN
       ======================================================== */

    const SESSION_KEY = "escuelaDigitalSession";

    const SESSION_DURATION = 8 * 60 * 60 * 1000;

    const HASH_ITERATIONS = 600000;

    const HASH_ALGORITHM = "SHA-256";

    const SALT_LENGTH = 32;

    const PASSWORD_MIN_LENGTH = 12;

    const ROLES = Object.freeze([

        "Coordinador",

        "Vinculación",

        "Administración",

        "Docente",

        "Alumno"

    ]);


    /* ========================================================
       2. CONEXIÓN CON LA BASE DE DATOS
       ======================================================== */

    async function getDatabase() {

        if (!window.EscuelaDB) {

            throw new Error(
                "No se encontró el archivo database.js."
            );

        }

        await window.EscuelaDB.open();

        return window.EscuelaDB;

    }


    /* ========================================================
       3. COMPROBAR DISPONIBILIDAD DE WEB CRYPTO
       ======================================================== */

    function checkCrypto() {

        if (

            !window.crypto ||

            !window.crypto.subtle ||

            !window.crypto.getRandomValues

        ) {

            throw new Error(

                "El navegador no permite utilizar Web Crypto " +

                "en este entorno."

            );

        }

    }


    /* ========================================================
       4. FUNCIONES AUXILIARES
       ======================================================== */

    function normalizeEmail(email) {

        return String(email || "")

            .trim()

            .toLowerCase();

    }


    function bytesToHex(bytes) {

        return Array.from(bytes)

            .map(byte => {

                return byte

                    .toString(16)

                    .padStart(2, "0");

            })

            .join("");

    }


    function hexToBytes(hex) {

        if (

            typeof hex !== "string" ||

            hex.length % 2 !== 0 ||

            !/^[0-9a-f]+$/i.test(hex)

        ) {

            throw new Error(
                "Formato criptográfico inválido."
            );

        }

        const bytes = new Uint8Array(hex.length / 2);

        for (let i = 0; i < bytes.length; i++) {

            bytes[i] = parseInt(

                hex.substring(i * 2, i * 2 + 2),

                16

            );

        }

        return bytes;

    }


    function generateRandomHex(length) {

        checkCrypto();

        const bytes = new Uint8Array(length);

        window.crypto.getRandomValues(bytes);

        return bytesToHex(bytes);

    }


    /* ========================================================
       5. VALIDACIÓN DE CONTRASEÑAS
       ======================================================== */

    function validatePassword(password) {

        if (typeof password !== "string") {

            throw new Error(
                "Introduce una contraseña válida."
            );

        }

        if (password.length < PASSWORD_MIN_LENGTH) {

            throw new Error(

                "La contraseña debe tener al menos " +

                PASSWORD_MIN_LENGTH +

                " caracteres."

            );

        }

        if (password.length > 128) {

            throw new Error(

                "La contraseña no puede superar los " +

                "128 caracteres."

            );

        }

        if (!password.trim()) {

            throw new Error(
                "La contraseña no puede estar vacía."
            );

        }

        return true;

    }


    /* ========================================================
       6. DERIVACIÓN CRIPTOGRÁFICA DE CONTRASEÑAS
       ======================================================== */

    async function derivePassword(
        password,
        salt,
        iterations
    ) {

        checkCrypto();

        const encoder = new TextEncoder();

        const keyMaterial = await crypto.subtle.importKey(

            "raw",

            encoder.encode(password),

            "PBKDF2",

            false,

            ["deriveBits"]

        );


        const derivedBits = await crypto.subtle.deriveBits(

            {

                name: "PBKDF2",

                salt: hexToBytes(salt),

                iterations: iterations,

                hash: HASH_ALGORITHM

            },

            keyMaterial,

            256

        );


        return bytesToHex(

            new Uint8Array(derivedBits)

        );

    }


    /* ========================================================
       7. GENERAR CREDENCIALES
       ======================================================== */

    async function createPasswordCredentials(password) {

        validatePassword(password);

        const salt = generateRandomHex(SALT_LENGTH);

        const hash = await derivePassword(

            password,

            salt,

            HASH_ITERATIONS

        );


        return {

            passwordHash: hash,

            passwordSalt: salt,

            passwordIterations: HASH_ITERATIONS,

            passwordAlgorithm: "PBKDF2-SHA256",

            passwordUpdatedAt: new Date().toISOString()

        };

    }


    /* ========================================================
       8. COMPARACIÓN DE VALORES
       ======================================================== */

    function compareHashes(first, second) {

        if (

            typeof first !== "string" ||

            typeof second !== "string" ||

            first.length !== second.length

        ) {

            return false;

        }

        let difference = 0;

        for (let i = 0; i < first.length; i++) {

            difference |=

                first.charCodeAt(i) ^

                second.charCodeAt(i);

        }

        return difference === 0;

    }


    /* ========================================================
       9. VERIFICAR CONTRASEÑA
       ======================================================== */

    async function verifyPassword(password, user) {

        if (

            !user ||

            typeof password !== "string" ||

            password.length > 128 ||

            !user.passwordHash ||

            !user.passwordSalt ||

            user.passwordAlgorithm !== "PBKDF2-SHA256" ||

            !Number.isInteger(user.passwordIterations) ||

            user.passwordIterations < 100000 ||

            user.passwordIterations > 2000000

        ) {

            return false;

        }


        const calculatedHash = await derivePassword(

            password,

            user.passwordSalt,

            user.passwordIterations

        );


        return compareHashes(

            calculatedHash,

            user.passwordHash

        );

    }


    /* ========================================================
       10. INFORMACIÓN PÚBLICA DEL USUARIO

       Evita incluir información criptográfica en la sesión.
       ======================================================== */

    function getPublicUser(user) {

        return {

            id: user.id,

            nombre: user.nombre,

            correo: user.correo,

            codigo: user.codigo || "",

            rol: user.rol,

            activo: user.activo === true

        };

    }


    /* ========================================================
       11. REGISTRO DE AUDITORÍA
       ======================================================== */

    async function registerAudit(action, user, details = {}) {

        try {

            const db = await getDatabase();

            await db.auditoria.add({

                accion: action,

                modulo: "Autenticación",

                usuarioId: user ? user.id : null,

                usuario: user ? user.correo : null,

                rol: user ? user.rol : null,

                detalles: details

            });

            return true;

        } catch (error) {

            console.error(

                "No se pudo registrar la auditoría.",

                error

            );

            return false;

        }

    }


    /* ========================================================
       12. CREAR SESIÓN LOCAL
       ======================================================== */

    function createSession(user) {

        const now = Date.now();

        const session = {

            sessionId: generateRandomHex(32),

            userId: user.id,

            rol: user.rol,

            passwordVersion: user.passwordUpdatedAt,

            createdAt: now,

            expiresAt: now + SESSION_DURATION

        };


        try {

            sessionStorage.setItem(

                SESSION_KEY,

                JSON.stringify(session)

            );

        } catch (error) {

            throw new Error(

                "No fue posible guardar la sesión local."

            );

        }

        return session;

    }


    /* ========================================================
       13. LEER SESIÓN
       ======================================================== */

    function readSession() {

        try {

            const storedSession = sessionStorage.getItem(

                SESSION_KEY

            );

            if (!storedSession) {

                return null;

            }

            const session = JSON.parse(storedSession);

            if (

                !session ||

                !Number.isSafeInteger(session.userId) ||

                !Number.isFinite(session.expiresAt) ||

                session.expiresAt <= Date.now() ||

                !ROLES.includes(session.rol)

            ) {

                clearSession();

                return null;

            }

            return session;

        } catch (error) {

            clearSession();

            return null;

        }

    }


    /* ========================================================
       14. ELIMINAR SESIÓN
       ======================================================== */

    function clearSession() {

        try {

            sessionStorage.removeItem(SESSION_KEY);

            sessionStorage.removeItem(

                "escuelaDigitalDemoUser"

            );

        } catch (error) {

            console.warn(

                "No se pudo limpiar el almacenamiento de sesión.",

                error

            );

        }

    }


    /* ========================================================
       15. INICIAR SESIÓN
       ======================================================== */

    async function login(email, password) {

        const db = await getDatabase();

        const normalizedEmail = normalizeEmail(email);

        if (

            !normalizedEmail ||

            typeof password !== "string" ||

            !password ||

            password.length > 128

        ) {

            throw new Error(

                "Introduce tu correo electrónico y contraseña."

            );

        }


        const user = await db.usuarios.getByEmail(

            normalizedEmail

        );


        if (

            !user ||

            user.activo !== true ||

            !ROLES.includes(user.rol)

        ) {

            await registerAudit(

                "acceso_rechazado",

                user || null

            );

            throw new Error(

                "Credenciales incorrectas o cuenta no disponible."

            );

        }


        const validPassword = await verifyPassword(

            password,

            user

        );


        if (!validPassword) {

            await registerAudit(

                "acceso_rechazado",

                user

            );

            throw new Error(

                "Credenciales incorrectas o cuenta no disponible."

            );

        }


        // Comprobar nuevamente el estado de la cuenta.

        const currentUser = await db.usuarios.getById(user.id);

        if (

            !currentUser ||

            currentUser.activo !== true ||

            currentUser.rol !== user.rol ||

            currentUser.passwordHash !== user.passwordHash ||

            currentUser.passwordSalt !== user.passwordSalt

        ) {

            throw new Error(

                "La cuenta fue modificada. Intenta nuevamente."

            );

        }


        createSession(currentUser);


        const audited = await registerAudit(

            "inicio_sesion",

            currentUser

        );


        return {

            usuario: getPublicUser(currentUser),

            auditoriaRegistrada: audited

        };

    }


    /* ========================================================
       16. OBTENER USUARIO DE LA SESIÓN ACTUAL
       ======================================================== */

    async function getCurrentUser() {

        const session = readSession();

        if (!session) {

            return null;

        }


        const db = await getDatabase();

        const user = await db.usuarios.getById(

            session.userId

        );


        if (

            !user ||

            user.activo !== true ||

            user.rol !== session.rol ||

            !user.passwordHash ||

            user.passwordUpdatedAt !== session.passwordVersion

        ) {

            clearSession();

            return null;

        }

        return getPublicUser(user);

    }


    /* ========================================================
       17. VALIDAR ACCESO SEGÚN PERFIL
       ======================================================== */

    async function requireRole(allowedRoles) {

        const user = await getCurrentUser();

        if (!user) {

            throw new Error(

                "Debes iniciar sesión para acceder."

            );

        }


        const roles = Array.isArray(allowedRoles)

            ? allowedRoles

            : [allowedRoles];


        if (!roles.includes(user.rol)) {

            throw new Error(

                "Tu perfil no tiene acceso a este módulo."

            );

        }

        return user;

    }


    /* ========================================================
       18. COMPROBAR CONFIGURACIÓN INICIAL

       Detecta si existe un coordinador activo con contraseña.
       ======================================================== */

    async function needsInitialSetup() {

        const db = await getDatabase();

        const users = await db.usuarios.getAll();

        const coordinator = users.find(user => {

            return (

                user.rol === "Coordinador" &&

                user.activo === true &&

                Boolean(user.passwordHash) &&

                Boolean(user.passwordSalt)

            );

        });

        return !coordinator;

    }


    /* ========================================================
       19. CONFIGURAR PRIMER COORDINADOR

       Permite aprovechar los registros creados anteriormente.
       ======================================================== */

    async function setupInitialCoordinator(data) {

        const db = await getDatabase();

        if (!(await needsInitialSetup())) {

            throw new Error(

                "La configuración inicial ya fue realizada."

            );

        }


        const nombre = String(data.nombre || "")

            .trim()

            .replace(/\s+/g, " ");


        const correo = normalizeEmail(data.correo);

        const codigo = String(data.codigo || "")

            .trim()

            .toUpperCase();


        if (nombre.length < 3 || nombre.length > 120) {

            throw new Error(
                "Introduce un nombre válido."
            );

        }


        if (

            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) ||

            correo.length > 254

        ) {

            throw new Error(
                "Introduce un correo electrónico válido."
            );

        }


        if (codigo.length > 40) {

            throw new Error(

                "El identificador no puede superar 40 caracteres."

            );

        }


        const credentials = await createPasswordCredentials(

            data.password

        );


        if (!(await needsInitialSetup())) {

            throw new Error(

                "Otro coordinador ya completó la configuración."

            );

        }


        const users = await db.usuarios.getAll();

        const existingUser = users.find(user => {

            return normalizeEmail(user.correo) === correo;

        });


        if (

            existingUser &&

            (

                existingUser.rol !== "Coordinador" ||

                existingUser.activo !== true ||

                existingUser.passwordHash

            )

        ) {

            throw new Error(

                "El correo pertenece a una cuenta que no puede " +

                "utilizarse para la configuración inicial."

            );

        }


        const duplicatedCode = codigo && users.some(user => {

            return (

                user.id !== (existingUser && existingUser.id) &&

                String(user.codigo || "").toUpperCase() === codigo

            );

        });


        if (duplicatedCode) {

            throw new Error(

                "El identificador institucional ya está registrado."

            );

        }


        const now = new Date().toISOString();

        let coordinator;


        if (existingUser) {

            coordinator = {

                ...existingUser,

                nombre: nombre,

                correo: correo,

                codigo: codigo || existingUser.codigo || "",

                ...credentials,

                actualizadoEn: now

            };

            await db.usuarios.update(coordinator);

        } else {

            coordinator = {

                nombre: nombre,

                correo: correo,

                codigo: codigo,

                rol: "Coordinador",

                activo: true,

                creadoEn: now,

                actualizadoEn: now,

                ...credentials

            };

            coordinator.id = await db.usuarios.add(

                coordinator

            );

        }


        const audited = await registerAudit(

            "configuracion_coordinador_inicial",

            coordinator

        );


        return {

            usuario: getPublicUser(coordinator),

            auditoriaRegistrada: audited

        };

    }


    /* ========================================================
       20. ASIGNAR CONTRASEÑA A UN USUARIO

       Operación administrativa local.
       ======================================================== */

    async function setUserPassword(userId, password) {

        const actor = await requireRole("Coordinador");

        const db = await getDatabase();

        const credentials = await createPasswordCredentials(

            password

        );


        // Volver a comprobar el perfil del operador.

        await requireRole("Coordinador");


        const user = await db.usuarios.getById(userId);

        if (!user) {

            throw new Error(

                "El usuario no existe."

            );

        }


        const updatedUser = {

            ...user,

            ...credentials,

            actualizadoEn: new Date().toISOString()

        };


        await db.usuarios.update(updatedUser);


        if (actor.id === userId) {

            clearSession();

        }


        const audited = await registerAudit(

            "contrasena_asignada",

            updatedUser,

            {

                operadorId: actor.id

            }

        );


        return {

            success: true,

            requiereNuevoAcceso: actor.id === userId,

            auditoriaRegistrada: audited

        };

    }


    /* ========================================================
       21. CAMBIAR CONTRASEÑA PERSONAL
       ======================================================== */

    async function changePassword(
        currentPassword,
        newPassword
    ) {

        const currentUser = await getCurrentUser();

        if (!currentUser) {

            throw new Error(

                "No hay una sesión activa."

            );

        }


        const db = await getDatabase();

        const user = await db.usuarios.getById(

            currentUser.id

        );


        if (!(await verifyPassword(currentPassword, user))) {

            throw new Error(

                "La contraseña actual es incorrecta."

            );

        }


        if (currentPassword === newPassword) {

            throw new Error(

                "La nueva contraseña debe ser diferente."

            );

        }


        const credentials = await createPasswordCredentials(

            newPassword

        );


        const latestUser = await db.usuarios.getById(user.id);

        if (

            !latestUser ||

            latestUser.activo !== true ||

            latestUser.passwordHash !== user.passwordHash

        ) {

            throw new Error(

                "La cuenta fue modificada. Intenta nuevamente."

            );

        }


        const updatedUser = {

            ...latestUser,

            ...credentials,

            actualizadoEn: new Date().toISOString()

        };


        await db.usuarios.update(updatedUser);

        clearSession();


        const audited = await registerAudit(

            "contrasena_modificada",

            updatedUser

        );


        return {

            success: true,

            requiereNuevoAcceso: true,

            auditoriaRegistrada: audited

        };

    }


    /* ========================================================
       22. CERRAR SESIÓN
       ======================================================== */

    async function logout() {

        let user = null;

        try {

            user = await getCurrentUser();

        } finally {

            clearSession();

        }


        if (user) {

            await registerAudit(

                "cierre_sesion",

                user

            );

        }

        return true;

    }


    /* ========================================================
       23. RUTAS DE LOS PORTALES
       ======================================================== */

    function getRolePage(role, fromPages = false) {

        const routes = {

            "Coordinador": "panel-coordinador.html",

            "Vinculación": "vinculacion.html",

            "Administración": "administracion.html",

            "Docente": "docente.html",

            "Alumno": "alumno.html"

        };


        if (!Object.prototype.hasOwnProperty.call(routes, role)) {

            throw new Error(

                "El perfil institucional no es válido."

            );

        }


        return (fromPages ? "" : "pages/") + routes[role];

    }


    /* ========================================================
       24. INTERFAZ PÚBLICA DE AUTENTICACIÓN
       ======================================================== */

    window.EscuelaAuth = Object.freeze({

        roles: ROLES,

        login: login,

        logout: logout,

        getCurrentUser: getCurrentUser,

        requireRole: requireRole,

        needsInitialSetup: needsInitialSetup,

        setupInitialCoordinator: setupInitialCoordinator,

        createPasswordCredentials: createPasswordCredentials,

        setUserPassword: setUserPassword,

        changePassword: changePassword,

        validatePassword: validatePassword,

        getRolePage: getRolePage

    });


})();
