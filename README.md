# Escuela Digital

Plataforma web universitaria con inicio de sesión único y redirección automática
según el perfil: **Coordinador, Vinculación, Administración, Docente y Alumno**.

HTML5 + CSS3 + JavaScript vainilla. Los datos se guardan en el navegador (IndexedDB).

## Cómo probarla

1. Abre la carpeta con un servidor local (por ejemplo, la extensión *Live Server* de
   VS Code, o XAMPP/Laragon) y entra a `index.html`. Evita abrir los archivos como
   `file://`.
2. La primera vez configuras la cuenta del **Coordinador general**.
3. Entra como coordinador → **Configuración → Generar datos de prueba**.
   Se crean estas cuentas, todas con la contraseña `Prueba#2026ok`:

| Perfil         | Correo                        |
|----------------|-------------------------------|
| Vinculación    | vinculacion@escuela.test      |
| Administración | administracion@escuela.test   |
| Docente        | docente1@escuela.test         |
| Docente        | docente2@escuela.test         |
| Alumno         | alumno1@escuela.test          |
| Alumno (tienda activa)    | alumno2@escuela.test |
| Alumno (tienda pendiente) | alumno3@escuela.test |

## Mapa del sitio por perfil

**Coordinador** (`pages/panel-coordinador.html` y módulos)
Panel general · Usuarios · Administradores (permisos por módulo) · Avisos ·
Calendario · Reportes · Auditoría · Vista supervisora (solo lectura) · Configuración

**Vinculación** (`pages/vinculacion.html`)
Gestión de usuarios (alumnos y docentes) · Convocatorias y becas · Calendario escolar ·
Servicio social y titulación · Control de tutorías

**Administración** (`pages/administracion.html`)
Generador de horarios · Aprobación de tiendas · Control de fondos y saldo virtual ·
Actividades internas

**Docente** (`pages/docente.html`)
Mi disponibilidad · Mi horario · Actividades · Calificaciones · Mis tutorías

**Alumno** (`pages/alumno.html`)
Inicio/avisos · Mi horario y calendario · Tareas y proyectos · Tutorías ·
Servicio social · Tienda escolar · Mi tienda · Mi perfil

Todos los perfiles tienen además **Mis notificaciones** y **Mi perfil**.

## Estructura de archivos

```
index.html                 Acceso y configuración inicial
pages/                     Una página por perfil y por módulo de coordinación
css/
  styles.css               Estilos base y paleta institucional
  login.css                Pantalla de acceso
  coordinador.css          Formularios, tablas, diálogos
  panel-coordinador.css    Tableros e indicadores
  avisos.css               Módulo de avisos
  portal.css               Portales por perfil
  portal-ui.css            Componentes de los módulos operativos
  modulos-coordinacion.css Calendario, reportes, auditoría, configuración
js/
  database.js              Base institucional (usuarios, avisos, eventos, auditoría)
  auth.js                  Autenticación (PBKDF2) y sesiones
  app.js                   Inicio de sesión y redirección por perfil
  academico-db.js          Base de módulos operativos (horarios, tiendas, fondos...)
  portal-ui.js             Componentes de interfaz reutilizables
  portal.js                Controlador de los portales y enrutador de secciones
  secciones-comunes.js     Notificaciones, Mi perfil, gestores de avisos y eventos
  alumno.js / docente.js / vinculacion.js / administracion.js
  coordinacion-modulo.js   Base de los módulos del coordinador
  calendario.js / reportes.js / auditoria.js / configuracion.js
  administradores.js / supervision.js
```

## Reglas del sistema implementadas

- **Control de acceso por perfil:** cada página valida el perfil de la sesión y bloquea
  a los demás. Coordinación puede retirar módulos a Vinculación y Administración.
- **Horarios en dos pasos:** el docente marca su disponibilidad; Administración solo
  puede asignar en esas horas y el sistema impide empalmes de aula, grupo y docente.
- **Tiendas moderadas:** toda tienda nace *Pendiente* y solo se publica al aprobarla.
- **Cartera virtual:** saldo ficticio recargado por Administración; el pedido descuenta
  existencias, cobra y abona en una sola operación (si algo falla, no se guarda nada).
- **Cuota de tutorías:** Vinculación asigna horas semanales; cada tutoría validada por
  el docente suma a su avance.
- **Correos automáticos:** cada evento crítico (tarea, calificación, convocatoria,
  tienda, pedido, horario, servicio social) genera un correo **simulado** en
  «Mis notificaciones» (función `notify` de `academico-db.js`).

## Pendiente para la publicación con servidor

Este proyecto funciona sin servidor. Para el despliegue en hosting con PHP + MySQL
(según el documento del proyecto):

- Mover la validación de perfiles al servidor (`$_SESSION`) y las consultas a PDO.
- Sustituir `notify()` por PHPMailer (SMTP) para enviar correos reales.
- Migrar los almacenes de IndexedDB a tablas MySQL.
