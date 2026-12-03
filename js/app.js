
/* ============================================================
   ESCUELA DIGITAL
   ARCHIVO: app.js
   MÓDULO: ACCESO INSTITUCIONAL

   Controlador principal de autenticación, configuración
   inicial y navegación entre portales institucionales.
   ============================================================ */

(function () {

    "use strict";


    /* ========================================================
       1. CONFIGURACIÓN GENERAL
       ======================================================== */

    const DB = window.EscuelaDB;

    const AUTH = window.EscuelaAuth;

    const $ = selector => document.querySelector(selector);


    // Los portales se habilitarán conforme sean desarrollados.

    const AVAILABLE_PORTALS = Object.freeze({

        "Coordinador": true,

        "Vinculación": true,

        "Administración": true,

        "Docente": true,

        "Alumno": true

    });


    let busy = false;

    let databaseReady = false;

    let toastTimeout = null;


    /* ========================================================
       2. REFERENCIAS A LA INTERFAZ
       ======================================================== */

    const elements = {

        dbDot: $("#db-dot"),

        dbStatus: $("#db-status"),

        loadingPanel: $("#loading-panel"),

        loadingMessage: $("#loading-message"),

        retryButton: $("#retry-button"),

        loginPanel: $("#login-panel"),

        setupPanel: $("#setup-panel"),

        loginForm: $("#login-form"),

        loginEmail: $("#login-email"),

        loginPassword: $("#login-password"),

        loginButton: $("#login-button"),

        loginMessage: $("#login-message"),

        setupForm: $("#setup-form"),

        setupName: $("#setup-name"),

        setupEmail: $("#setup-email"),

        setupCode: $("#setup-code"),

        setupPassword: $("#setup-password"),

        setupConfirmPassword: $("#setup-confirm-password"),

        setupButton: $("#setup-button"),

        setupMessage: $("#setup-message"),

        passwordStrengthFill: $("#password-strength-fill"),

        passwordStrengthLabel: $("#password-strength-label"),

        requirementLength: $("#requirement-length"),

        requirementMixed: $("#requirement-mixed"),

        passwordMatch: $("#password-match"),

        forgotPasswordButton: $("#forgot-password-button"),

        passwordHelpDialog: $("#password-help-dialog"),

        closeHelpButton: $("#close-help-button"),

        acceptHelpButton: $("#accept-help-button"),

        currentYear: $("#current-year"),

        toast: $("#toast")

    };


    /* ========================================================
       3. COMPROBAR ELEMENTOS NECESARIOS
       ======================================================== */

    function validateInterface() {

        const missingElements = Object.entries(elements)

            .filter(([key, element]) => !element)

            .map(([key]) => key);


        if (missingElements.length > 0) {

            throw new Error(

                "Faltan elementos en index.html: " +

                missingElements.join(", ")

            );

        }

    }


    /* ========================================================
       4. NOTIFICACIONES GENERALES
       ======================================================== */

    function showToast(message, type = "") {

        elements.toast.textContent = message;

        elements.toast.className =

            "toast show" + (type ? " " + type : "");


        clearTimeout(toastTimeout);


        toastTimeout = setTimeout(() => {

            elements.toast.classList.remove("show");

        }, 4500);

    }


    /* ========================================================
       5. MENSAJES DE LOS FORMULARIOS
       ======================================================== */

    function showMessage(element, message, type = "error") {

        element.textContent = message;

        element.className =

            "authentication-message " + type;

        element.hidden = false;

    }


    function clearMessage(element) {

        element.textContent = "";

        element.className = "authentication-message";

        element.hidden = true;

    }


    function clearAllMessages() {

        clearMessage(elements.loginMessage);

        clearMessage(elements.setupMessage);

    }


    /* ========================================================
       6. ESTADO DE CONEXIÓN
       ======================================================== */

    function updateDatabaseStatus(status, message) {

        elements.dbDot.className =

            "status-dot" + (status ? " " + status : "");

        elements.dbStatus.textContent = message;

    }


    /* ========================================================
       7. CAMBIAR PANTALLA
       ======================================================== */

    function showPanel(panelName) {

        elements.loadingPanel.hidden = true;

        elements.loginPanel.hidden = true;

        elements.setupPanel.hidden = true;


        switch (panelName) {

            case "loading":

                elements.loadingPanel.hidden = false;

                break;


            case "login":

                elements.loginPanel.hidden = false;

                break;


            case "setup":

                elements.setupPanel.hidden = false;

                break;

        }

    }


    /* ========================================================
       8. CONTROL DE CARGA
       ======================================================== */

    function setLoading(message) {

        elements.loadingPanel.classList.remove("error");

        elements.loadingPanel.querySelector("h2")

            .textContent = "Preparando Escuela Digital";

        elements.loadingMessage.textContent = message;

        elements.retryButton.hidden = true;

        showPanel("loading");

    }


    function showLoadingError(message) {

        elements.loadingPanel.classList.add("error");

        elements.loadingPanel.querySelector("h2")

            .textContent = "No se pudo iniciar la plataforma";

        elements.loadingMessage.textContent = message;

        elements.retryButton.hidden = false;

        showPanel("loading");

    }


    /* ========================================================
       9. BLOQUEAR OPERACIONES SIMULTÁNEAS
       ======================================================== */

    function setBusy(value, formType = null) {

        busy = value;


        elements.loginForm

            .querySelectorAll("input, button")

            .forEach(element => {

                element.disabled = value || !databaseReady;

            });


        elements.setupForm

            .querySelectorAll("input, button")

            .forEach(element => {

                element.disabled = value || !databaseReady;

            });


        elements.retryButton.disabled = value;


        elements.loginForm.setAttribute(

            "aria-busy",

            String(value && formType === "login")

        );


        elements.setupForm.setAttribute(

            "aria-busy",

            String(value && formType === "setup")

        );


        elements.loginButton.classList.toggle(

            "is-loading",

            value && formType === "login"

        );


        elements.setupButton.classList.toggle(

            "is-loading",

            value && formType === "setup"

        );


        elements.loginButton.querySelector("span")

            .textContent = value && formType === "login"

                ? "Verificando credenciales..."

                : "Iniciar sesión";


        elements.setupButton.querySelector("span")

            .textContent = value && formType === "setup"

                ? "Configurando plataforma..."

                : "Configurar plataforma";

    }


    /* ========================================================
       10. VALIDACIÓN VISUAL DE CAMPOS
       ======================================================== */

    function setInvalid(input, invalid) {

        if (invalid) {

            input.setAttribute("aria-invalid", "true");

        } else {

            input.removeAttribute("aria-invalid");

        }

    }


    function clearInvalidFields(form) {

        form.querySelectorAll("[aria-invalid]")

            .forEach(input => {

                input.removeAttribute("aria-invalid");

            });

    }


    /* ========================================================
       11. MOSTRAR Y OCULTAR CONTRASEÑAS
       ======================================================== */

    function setupPasswordToggles() {

        document.querySelectorAll("[data-password-target]")

            .forEach(button => {

                button.addEventListener("click", () => {

                    const targetId =

                        button.dataset.passwordTarget;

                    const input =

                        document.getElementById(targetId);


                    if (!input || busy) return;


                    const visible =

                        input.type === "password";


                    input.type = visible

                        ? "text"

                        : "password";


                    button.setAttribute(

                        "aria-pressed",

                        String(visible)

                    );


                    button.setAttribute(

                        "aria-label",

                        visible

                            ? "Ocultar contraseña"

                            : "Mostrar contraseña"

                    );

                });

            });

    }


    function hideAllPasswords() {

        document.querySelectorAll("[data-password-target]")

            .forEach(button => {

                const input = document.getElementById(

                    button.dataset.passwordTarget

                );


                if (input) {

                    input.type = "password";

                }


                button.setAttribute("aria-pressed", "false");

                button.setAttribute(

                    "aria-label",

                    "Mostrar contraseña"

                );

            });

    }


    /* ========================================================
       12. INDICADOR ORIENTATIVO DE CONTRASEÑA
       ======================================================== */

    function updatePasswordStrength() {

        const password = elements.setupPassword.value;


        const hasLength = password.length >= 12;

        const hasLower = /[a-z]/.test(password);

        const hasUpper = /[A-Z]/.test(password);

        const hasNumber = /[0-9]/.test(password);

        const hasSymbol = /[^a-zA-Z0-9\s]/.test(password);


        const hasMixed =

            hasLower &&

            hasUpper &&

            hasNumber &&

            hasSymbol;


        elements.requirementLength.classList.toggle(

            "valid",

            hasLength

        );


        elements.requirementMixed.classList.toggle(

            "valid",

            hasMixed

        );


        let score = 0;

        let state = "";

        let label = "Sin contraseña";


        if (password.length > 0) {

            if (hasLength) score += 2;

            if (password.length >= 16) score++;

            if (password.length >= 20) score++;

            if (hasLower) score++;

            if (hasUpper) score++;

            if (hasNumber) score++;

            if (hasSymbol) score++;


            if (

                !hasLength ||

                /^(.)\1+$/.test(password)

            ) {

                state = "weak";

                label = "Débil";

            } else if (score <= 4) {

                state = "fair";

                label = "Regular";

            } else if (score <= 6) {

                state = "good";

                label = "Buena";

            } else {

                state = "strong";

                label = "Fuerte";

            }

        }


        elements.passwordStrengthFill.className =

            "strength-fill" + (state ? " " + state : "");


        elements.passwordStrengthLabel.className = state;

        elements.passwordStrengthLabel.textContent = label;


        updatePasswordMatch();

    }


    /* ========================================================
       13. CONFIRMAR CONTRASEÑA
       ======================================================== */

    function updatePasswordMatch() {

        const password = elements.setupPassword.value;

        const confirmation =

            elements.setupConfirmPassword.value;


        if (!confirmation) {

            elements.passwordMatch.textContent = "";

            elements.passwordMatch.className =

                "password-match";

            setInvalid(

                elements.setupConfirmPassword,

                false

            );

            return false;

        }


        const matches = password === confirmation;


        elements.passwordMatch.textContent = matches

            ? "Las contraseñas coinciden."

            : "Las contraseñas no coinciden.";


        elements.passwordMatch.className =

            "password-match " +

            (matches ? "success" : "error");


        setInvalid(

            elements.setupConfirmPassword,

            !matches

        );


        return matches;

    }


    /* ========================================================
       14. RECUPERACIÓN DE CONTRASEÑA
       ======================================================== */

    function openPasswordHelp() {

        if (busy) return;


        if (!elements.passwordHelpDialog.open) {

            elements.passwordHelpDialog.showModal();

        }

    }


    function closePasswordHelp() {

        if (elements.passwordHelpDialog.open) {

            elements.passwordHelpDialog.close();

        }

    }


    /* ========================================================
       15. REDIRECCIÓN SEGÚN PERFIL
       ======================================================== */

    async function redirectToPortal(user) {

        if (!user || !AUTH.roles.includes(user.rol)) {

            throw new Error(

                "No se pudo identificar el perfil institucional."

            );

        }


        if (!AVAILABLE_PORTALS[user.rol]) {

            await AUTH.logout();

            showPanel("login");


            showMessage(

                elements.loginMessage,

                "Tus credenciales son correctas, pero el portal " +

                "de " + user.rol +

                " todavía no está disponible.",

                "warning"

            );


            return false;

        }


        const route = AUTH.getRolePage(user.rol);


        setLoading(

            "Abriendo el portal de " + user.rol + "..."

        );


        window.location.replace(route);

        return true;

    }


    /* ========================================================
       16. RECUPERAR COORDINADOR EXISTENTE

       Aprovecha las cuentas registradas en etapas anteriores.
       ======================================================== */

    async function prefillCoordinator() {

        const users = await DB.usuarios.getAll();


        const candidates = users.filter(user => {

            return (

                user.rol === "Coordinador" &&

                user.activo === true &&

                !user.passwordHash

            );

        });


        // Solo rellenar automáticamente si existe un candidato.

        if (candidates.length === 1) {

            const coordinator = candidates[0];


            elements.setupName.value =

                coordinator.nombre || "";


            elements.setupEmail.value =

                coordinator.correo || "";


            elements.setupCode.value =

                coordinator.codigo || "";

        }

    }


    /* ========================================================
       17. CONFIGURACIÓN INICIAL DEL COORDINADOR
       ======================================================== */

    async function handleInitialSetup(event) {

        event.preventDefault();


        if (busy || !databaseReady) return;


        clearMessage(elements.setupMessage);

        clearInvalidFields(elements.setupForm);


        const data = {

            nombre: elements.setupName.value.trim(),

            correo: elements.setupEmail.value

                .trim()

                .toLowerCase(),

            codigo: elements.setupCode.value.trim(),

            password: elements.setupPassword.value

        };


        const confirmation =

            elements.setupConfirmPassword.value;


        if (data.nombre.length < 3) {

            setInvalid(elements.setupName, true);


            showMessage(

                elements.setupMessage,

                "Introduce un nombre válido."

            );


            elements.setupName.focus();

            return;

        }


        if (data.password !== confirmation) {

            setInvalid(

                elements.setupConfirmPassword,

                true

            );


            showMessage(

                elements.setupMessage,

                "Las contraseñas no coinciden."

            );


            elements.setupConfirmPassword.focus();

            return;

        }


        try {

            AUTH.validatePassword(data.password);

        } catch (error) {

            setInvalid(elements.setupPassword, true);

            showMessage(elements.setupMessage, error.message);

            elements.setupPassword.focus();

            return;

        }


        setBusy(true, "setup");

        let accountCreated = false;


        try {

            const result =

                await AUTH.setupInitialCoordinator(data);


            accountCreated = true;


            // Limpiar contraseñas de la interfaz.

            elements.setupForm.reset();

            hideAllPasswords();

            updatePasswordStrength();


            // Mostrar el inicio de sesión.

            elements.loginForm.reset();

            elements.loginEmail.value =

                result.usuario.correo;


            clearAllMessages();

            showPanel("login");


            let message =

                "La cuenta del coordinador se configuró " +

                "correctamente. Ya puedes iniciar sesión.";


            if (!result.auditoriaRegistrada) {

                message +=

                    " No se pudo registrar la auditoría.";

            }


            showMessage(

                elements.loginMessage,

                message,

                "success"

            );


            showToast(

                "Configuración inicial completada.",

                "success"

            );


        } catch (error) {

            console.error(

                "Error en la configuración inicial:",

                error

            );


            if (accountCreated) {

                showPanel("login");


                showMessage(

                    elements.loginMessage,

                    "La cuenta fue configurada. Recarga la " +

                    "página si no puedes iniciar sesión.",

                    "warning"

                );

            } else {

                showMessage(

                    elements.setupMessage,

                    error.message ||

                    "No se pudo configurar la plataforma."

                );

            }


        } finally {

            // Eliminar la referencia local a la contraseña.

            data.password = "";

            setBusy(false);

        }


        if (accountCreated) {

            elements.loginPassword.focus();

        }

    }


    /* ========================================================
       18. INICIAR SESIÓN
       ======================================================== */

    async function handleLogin(event) {

        event.preventDefault();


        if (busy || !databaseReady) return;


        clearMessage(elements.loginMessage);

        clearInvalidFields(elements.loginForm);


        const email = elements.loginEmail.value

            .trim()

            .toLowerCase();


        const password = elements.loginPassword.value;


        if (!email || !password) {

            showMessage(

                elements.loginMessage,

                "Introduce tu correo electrónico y contraseña."

            );

            return;

        }


        setBusy(true, "login");

        let navigating = false;


        try {

            const result = await AUTH.login(

                email,

                password

            );


            elements.loginPassword.value = "";

            hideAllPasswords();


            if (!result.auditoriaRegistrada) {

                console.warn(

                    "El acceso fue válido, pero no se pudo " +

                    "registrar la auditoría."

                );

            }


            navigating = await redirectToPortal(

                result.usuario

            );


        } catch (error) {

            console.error("Error de acceso:", error);


            showPanel("login");


            showMessage(

                elements.loginMessage,

                error.message ||

                "No fue posible iniciar sesión."

            );


            elements.loginPassword.value = "";

            hideAllPasswords();


        } finally {

            if (!navigating) {

                setBusy(false);

            }

        }


        if (!navigating) {

            elements.loginPassword.focus();

        }

    }


    /* ========================================================
       19. VERIFICAR COMPATIBILIDAD DEL NAVEGADOR
       ======================================================== */

    function checkBrowserCompatibility() {

        if (!window.indexedDB) {

            throw new Error(

                "El navegador no admite IndexedDB."

            );

        }


        if (

            !window.crypto ||

            !window.crypto.subtle ||

            !window.crypto.getRandomValues

        ) {

            throw new Error(

                "Web Crypto no está disponible en este entorno. " +

                "No es posible configurar las contraseñas."

            );

        }


        // Comprobar si el navegador permite guardar sesiones.

        try {

            const testKey = "escuelaDigitalStorageTest";

            sessionStorage.setItem(testKey, "1");

            sessionStorage.removeItem(testKey);

        } catch (error) {

            throw new Error(

                "El navegador no permite utilizar el " +

                "almacenamiento de sesiones."

            );

        }

    }


    /* ========================================================
       20. INICIALIZAR LA PLATAFORMA
       ======================================================== */

    async function initialize() {

        if (busy) return;


        databaseReady = false;

        clearAllMessages();

        setBusy(true);


        setLoading(

            "Verificando la configuración de la plataforma."

        );


        updateDatabaseStatus(

            "",

            "Conectando con la base de datos..."

        );


        let navigating = false;


        try {

            if (!DB) {

                throw new Error(

                    "No se encontró el archivo database.js."

                );

            }


            if (!AUTH) {

                throw new Error(

                    "No se encontró el archivo auth.js."

                );

            }


            checkBrowserCompatibility();


            await DB.open();

            databaseReady = true;


            updateDatabaseStatus(

                "ready",

                "Base local disponible"

            );


            // Comprobar si existe una sesión vigente.

            const currentUser =

                await AUTH.getCurrentUser();


            if (currentUser) {

                navigating = await redirectToPortal(

                    currentUser

                );

                return;

            }


            // Comprobar si existe un coordinador configurado.

            const requiresSetup =

                await AUTH.needsInitialSetup();


            if (requiresSetup) {

                await prefillCoordinator();

                showPanel("setup");

            } else {

                showPanel("login");

            }


            console.log(

                "Escuela Digital iniciada correctamente."

            );


        } catch (error) {

            console.error(

                "Error al iniciar Escuela Digital:",

                error

            );


            databaseReady = false;


            updateDatabaseStatus(

                "error",

                "Error de almacenamiento o configuración"

            );


            showLoadingError(

                error.message ||

                "No fue posible iniciar Escuela Digital."

            );


        } finally {

            if (!navigating) {

                setBusy(false);

            }

        }


        if (databaseReady && !navigating) {

            if (!elements.setupPanel.hidden) {

                if (elements.setupName.value) {

                    elements.setupPassword.focus();

                } else {

                    elements.setupName.focus();

                }

            } else if (!elements.loginPanel.hidden) {

                elements.loginEmail.focus();

            }

        }

    }


    /* ========================================================
       21. CONFIGURAR EVENTOS
       ======================================================== */

    function setupEvents() {

        elements.loginForm.addEventListener(

            "submit",

            handleLogin

        );


        elements.setupForm.addEventListener(

            "submit",

            handleInitialSetup

        );


        elements.setupPassword.addEventListener(

            "input",

            updatePasswordStrength

        );


        elements.setupConfirmPassword.addEventListener(

            "input",

            updatePasswordMatch

        );


        elements.forgotPasswordButton.addEventListener(

            "click",

            openPasswordHelp

        );


        elements.closeHelpButton.addEventListener(

            "click",

            closePasswordHelp

        );


        elements.acceptHelpButton.addEventListener(

            "click",

            closePasswordHelp

        );


        elements.retryButton.addEventListener(

            "click",

            initialize

        );


        elements.passwordHelpDialog.addEventListener(

            "click",

            event => {

                if (

                    event.target ===

                    elements.passwordHelpDialog

                ) {

                    closePasswordHelp();

                }

            }

        );


        // Limpiar las marcas de error al modificar los campos.

        document.querySelectorAll(

            "#login-form input, #setup-form input"

        ).forEach(input => {

            input.addEventListener("input", () => {

                if (

                    input !== elements.setupConfirmPassword

                ) {

                    setInvalid(input, false);

                }

            });

        });


        setupPasswordToggles();


        // Revisar la sesión si la página vuelve desde la caché.

        window.addEventListener("pageshow", event => {

            if (event.persisted) {

                window.location.reload();

            }

        });

    }


    /* ========================================================
       22. CONFIGURACIÓN GENERAL DE LA INTERFAZ
       ======================================================== */

    function setupInterface() {

        elements.currentYear.textContent =

            new Date().getFullYear();


        hideAllPasswords();

        updatePasswordStrength();

        clearAllMessages();

    }


    /* ========================================================
       23. ARRANQUE DE LA APLICACIÓN
       ======================================================== */

    document.addEventListener(

        "DOMContentLoaded",

        async () => {

            try {

                validateInterface();

                setupEvents();

                setupInterface();

                await initialize();

            } catch (error) {

                console.error(

                    "Error crítico de la aplicación:",

                    error

                );


                if (elements.loadingMessage) {

                    elements.loadingMessage.textContent =

                        error.message ||

                        "Error crítico al iniciar la aplicación.";

                }


                if (elements.loadingPanel) {

                    elements.loadingPanel.classList.add(

                        "error"

                    );

                }

            }

        }

    );


})();
