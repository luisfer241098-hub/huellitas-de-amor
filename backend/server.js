
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config();
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const INTEROP_ENDPOINT_URL = process.env.INTEROP_ENDPOINT_URL || 'https://jsonplaceholder.typicode.com/posts';

app.use(cors());
app.use(express.json({ limit: '10mb' }));

const rutaFrontend = path.join(__dirname, '../frontend');
app.use(express.static(rutaFrontend));

app.get('/', (req, res) => {
    res.sendFile(path.join(rutaFrontend, 'Paginaprincipal.html'));
});

const contieneCaracteresProhibidos = (texto) => {
    if (!texto) return false;
    return /[<>+="'();*/]/.test(String(texto));
};

// Firmas hexadecimales (Magic Numbers) permitidas para imágenes:
// JPEG/JPG: FF D8 FF
// PNG:      89 50 4E 47 0D 0A 1A 0A
// GIF 87a:  47 49 46 38 37 61
// GIF 89a:  47 49 46 38 39 61
// WEBP:     52 49 46 46 ... 57 45 42 50
const FIRMAS_IMAGEN_HEX = [
    "FFD8FF",
    "89504E470D0A1A0A",
    "474946383761",
    "474946383961"
];

const tieneMagicNumberImagenValido = (base64Data) => {
    try {
        const limpio = String(base64Data || "").replace(/\s+/g, "");
        if (!limpio) return false;
        const buffer = Buffer.from(limpio, "base64");
        if (!buffer || buffer.length < 3) return false;

        const hex = buffer.subarray(0, 16).toString("hex").toUpperCase();
        const coincideFirmaDirecta = FIRMAS_IMAGEN_HEX.some((firma) => hex.startsWith(firma));
        if (coincideFirmaDirecta) return true;

        // Soporte adicional para WEBP (RIFF....WEBP)
        if (buffer.length >= 12 && hex.startsWith("52494646") && hex.slice(16, 24) === "57454250") {
            return true;
        }

        return false;
    } catch (error) {
        return false;
    }
};

const esImagenSegura = (url) => {
    if (!url || typeof url !== "string") return false;
    const limpia = url.trim();

    const matchDataUrl = limpia.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
    if (matchDataUrl) {
        return tieneMagicNumberImagenValido(matchDataUrl[2]);
    }

    if (/^(https?:\/\/|\/|\.\/|\.\.\/)?[a-zA-Z0-9_\-./%?=&]+$/.test(limpia) && !/[<>'"]/.test(limpia)) {
        return true;
    }
    return false;
};

const parsearIdValido = (rawId) => {
    const id = Number(rawId);
    return Number.isInteger(id) && id > 0 ? id : null;
};

const hashearPassword = (password) => {
    return crypto.createHash('sha256').update(String(password)).digest('hex');
};

const formatearMascota = (row) => ({
    id: row.id_mascota,
    nombre: row.nombre,
    especie: row.especie,
    raza: row.raza,
    edad: row.edad,
    tamano: row.tamano,
    estado: row.estado,
    descripcion: row.descripcion || "Mascota registrada en el centro.",
    imagenUrl: esImagenSegura(row.imagen_url) ? row.imagen_url : "",
    ciudad: "Tláhuac",
    centro: "Centro Patitas de Tláhuac",
    emoji: row.especie === "gato" ? "🐈" : "🐕"
});

const formatearSolicitud = (row) => ({
    id: row.id_solicitud,
    mascotaId: row.id_mascota,
    mascotaNombre: row.mascota_nombre,
    nombre: row.nombre_solicitante,
    correo: row.correo,
    telefono: row.telefono,
    vivienda: row.vivienda,
    motivo: row.motivo,
    recomendacion: row.recomendacion,
    prioridad: row.prioridad,
    estatus: row.estatus,
    fecha: row.fecha_registro
        ? new Date(row.fecha_registro).toLocaleString("es-MX")
        : new Date().toLocaleString("es-MX")
});

// ==========================================
// USUARIOS: REGISTRO Y LOGIN EN MYSQL
// ==========================================
app.post('/api/registro', async (req, res) => {
    const { nombre, correo, password, rol } = req.body;

    if (!nombre || !correo || !password) {
        return res.status(400).json({
            exito: false,
            mensaje: "Todos los campos de registro son obligatorios."
        });
    }

    if (contieneCaracteresProhibidos(nombre) || contieneCaracteresProhibidos(correo)) {
        return res.status(400).json({
            exito: false,
            mensaje: "⚠️ Registro bloqueado: Se detectaron caracteres no permitidos."
        });
    }

    if (String(password).length < 8) {
        return res.status(400).json({
            exito: false,
            mensaje: "La contraseña debe tener al menos 8 caracteres."
        });
    }

    const correoLimpio = String(correo).trim().toLowerCase();
    const rolValido = rol === "centro" ? "centro" : "adoptante";

    try {
        const [existentes] = await db.query(
            'SELECT id_usuario FROM usuarios WHERE correo = ?',
            [correoLimpio]
        );

        if (existentes.length > 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "Ese correo electrónico ya está registrado en la base de datos."
            });
        }

        const [result] = await db.query(
            `INSERT INTO usuarios (nombre, correo, password_hash, rol)
             VALUES (?, ?, ?, ?)`,
            [String(nombre).trim(), correoLimpio, hashearPassword(password), rolValido]
        );

        return res.status(201).json({
            exito: true,
            mensaje: `¡Cuenta creada y guardada en MySQL para ${String(nombre).trim()}!`,
            usuario: {
                id: result.insertId,
                nombre: String(nombre).trim(),
                correo: correoLimpio,
                rol: rolValido
            }
        });
    } catch (error) {
        console.error('Error al registrar usuario en MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al guardar el usuario en la base de datos."
        });
    }
});

app.post('/api/login', async (req, res) => {
    const { correo, password } = req.body;

    if (!correo || !password) {
        return res.status(400).json({
            exito: false,
            mensaje: "Por favor, completa todos los campos."
        });
    }

    if (contieneCaracteresProhibidos(correo)) {
        return res.status(400).json({
            exito: false,
            mensaje: "⚠️ Acción bloqueada: Se detectaron caracteres no permitidos."
        });
    }

    const correoLimpio = String(correo).trim().toLowerCase();
    const hashIntento = hashearPassword(password);

    try {
        const [rows] = await db.query(
            'SELECT id_usuario, nombre, correo, rol FROM usuarios WHERE correo = ? AND password_hash = ?',
            [correoLimpio, hashIntento]
        );

        if (rows.length === 0) {
            return res.status(401).json({
                exito: false,
                mensaje: "Correo o contraseña incorrectos."
            });
        }

        return res.status(200).json({
            exito: true,
            mensaje: `¡Bienvenido de nuevo, ${rows[0].nombre}!`,
            usuario: rows[0]
        });
    } catch (error) {
        console.error('Error al iniciar sesión en MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al validar credenciales en la base de datos."
        });
    }
});

// ==========================================
// ENDPOINT: Información general del centro
// ==========================================
app.get('/api/centro-info', async (req, res) => {
    try {
        const [centros] = await db.query('SELECT * FROM centros ORDER BY id_centro ASC LIMIT 1');
        const [conteo] = await db.query(
            'SELECT COUNT(*) AS disponibles FROM mascotas WHERE estado = ?',
            ['disponible']
        );

        const centroBase = centros[0] || {
            nombre_centro: "Centro Patitas de Tláhuac",
            ubicacion: "Alcaldía Tláhuac, CDMX",
            horario: "Lunes a Sábado de 10:00 AM a 5:00 PM",
            estado_sistema: "Operativo y conectado a MySQL"
        };

        return res.status(200).json({
            nombreCentro: centroBase.nombre_centro,
            ubicacion: centroBase.ubicacion,
            horario: centroBase.horario,
            mascotasDisponibles: conteo[0].disponibles,
            estadoSistema: centroBase.estado_sistema
        });
    } catch (error) {
        console.error('Error al consultar información del centro en MySQL:', error);
        return res.status(500).json({
            error: "Error interno al consultar la información del centro en la base de datos."
        });
    }
});

// ==========================================
// MASCOTAS: CRUD EN MYSQL
// ==========================================
app.get('/api/mascotas', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM mascotas ORDER BY id_mascota DESC');
        const datos = rows.map(formatearMascota);

        return res.status(200).json({
            exito: true,
            total: datos.length,
            datos
        });
    } catch (error) {
        console.error('Error al obtener mascotas desde MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al consultar las mascotas en la base de datos."
        });
    }
});

app.get('/api/mascotas/:id', async (req, res) => {
    const id = parsearIdValido(req.params.id);
    if (!id) {
        return res.status(400).json({
            exito: false,
            mensaje: "Error: El identificador de la mascota no es válido."
        });
    }

    try {
        const [rows] = await db.query('SELECT * FROM mascotas WHERE id_mascota = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({
                exito: false,
                mensaje: "Error: El registro solicitado no existe en la base de datos."
            });
        }

        const objeto = formatearMascota(rows[0]);
        return res.status(200).json({
            exito: true,
            mensaje: `Registro consultado con éxito: ${objeto.nombre}`,
            propiedadesDisponibles: Object.keys(objeto),
            objeto
        });
    } catch (error) {
        console.error('Error al consultar mascota por ID:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al consultar la mascota."
        });
    }
});

app.post('/api/mascotas', async (req, res) => {
    const { nombre, especie, raza, edad, tamano, estado, descripcion, imagenUrl } = req.body;

    if (!nombre || !raza || !edad || !especie) {
        return res.status(400).json({
            exito: false,
            mensaje: "Error en el servidor: Los campos obligatorios de la mascota están incompletos."
        });
    }

    const imgLimpia = imagenUrl ? String(imagenUrl).trim() : "";

    if (
        contieneCaracteresProhibidos(nombre) ||
        contieneCaracteresProhibidos(raza) ||
        contieneCaracteresProhibidos(descripcion) ||
        (imgLimpia && !esImagenSegura(imgLimpia))
    ) {
        return res.status(400).json({
            exito: false,
            mensaje: "⚠️ Publicación rechazada por el servidor: Se detectaron caracteres o firma de imagen no válida."
        });
    }

    try {
        const [result] = await db.query(
            `INSERT INTO mascotas (nombre, especie, raza, edad, tamano, estado, descripcion, imagen_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                String(nombre).trim(),
                String(especie).toLowerCase().trim(),
                String(raza).trim(),
                String(edad).trim(),
                tamano || "mediano",
                estado || "disponible",
                descripcion ? String(descripcion).trim() : "Sin descripción.",
                imgLimpia
            ]
        );

        const [creadas] = await db.query('SELECT * FROM mascotas WHERE id_mascota = ?', [result.insertId]);
        const objetoCreado = formatearMascota(creadas[0]);

        return res.status(201).json({
            exito: true,
            mensaje: `¡Mascota "${objetoCreado.nombre}" registrada con éxito en MySQL!`,
            objetoCreado
        });
    } catch (error) {
        console.error('Error al insertar mascota en MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al guardar la mascota en la base de datos."
        });
    }
});

app.put('/api/mascotas/:id', async (req, res) => {
    const id = parsearIdValido(req.params.id);
    if (!id) {
        return res.status(400).json({
            exito: false,
            mensaje: "Error de servidor: El identificador del registro no es válido."
        });
    }

    const { nombre, especie, raza, edad, tamano, estado, descripcion, imagenUrl } = req.body;
    const imgLimpia = imagenUrl !== undefined && imagenUrl !== null ? String(imagenUrl).trim() : undefined;

    if (
        (nombre !== undefined && (!String(nombre).trim() || contieneCaracteresProhibidos(nombre))) ||
        (raza !== undefined && contieneCaracteresProhibidos(raza)) ||
        (descripcion !== undefined && contieneCaracteresProhibidos(descripcion)) ||
        (imgLimpia && !esImagenSegura(imgLimpia))
    ) {
        return res.status(400).json({
            exito: false,
            mensaje: "⚠️ Modificación bloqueada por el servidor: Se detectaron datos o firma de imagen no válida."
        });
    }

    try {
        const [rows] = await db.query('SELECT * FROM mascotas WHERE id_mascota = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({
                exito: false,
                mensaje: "Error de servidor: El registro que desea modificar no existe."
            });
        }

        const actual = rows[0];
        const nuevaEspecie = especie !== undefined ? String(especie).toLowerCase().trim() : actual.especie;

        await db.query(
            `UPDATE mascotas
             SET nombre = ?, especie = ?, raza = ?, edad = ?, tamano = ?, estado = ?, descripcion = ?, imagen_url = ?
             WHERE id_mascota = ?`,
            [
                nombre !== undefined ? String(nombre).trim() : actual.nombre,
                nuevaEspecie,
                raza !== undefined ? String(raza).trim() : actual.raza,
                edad !== undefined ? String(edad).trim() : actual.edad,
                tamano !== undefined ? tamano : actual.tamano,
                estado !== undefined ? estado : actual.estado,
                descripcion !== undefined ? String(descripcion).trim() : actual.descripcion,
                imgLimpia !== undefined ? imgLimpia : actual.imagen_url,
                id
            ]
        );

        const [actualizadas] = await db.query('SELECT * FROM mascotas WHERE id_mascota = ?', [id]);
        const objetoActualizado = formatearMascota(actualizadas[0]);

        return res.status(200).json({
            exito: true,
            mensaje: "Registro modificado correctamente en MySQL.",
            objetoActualizado
        });
    } catch (error) {
        console.error('Error al actualizar mascota en MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al actualizar el registro en la base de datos."
        });
    }
});

app.delete('/api/mascotas/:id', async (req, res) => {
    const id = parsearIdValido(req.params.id);
    if (!id) {
        return res.status(400).json({
            exito: false,
            mensaje: "Error de servidor: El identificador del registro no es válido."
        });
    }

    try {
        const [rows] = await db.query('SELECT * FROM mascotas WHERE id_mascota = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({
                exito: false,
                mensaje: "Registro no encontrado en la base de datos."
            });
        }

        const eliminada = formatearMascota(rows[0]);
        await db.query('DELETE FROM mascotas WHERE id_mascota = ?', [id]);

        return res.status(200).json({
            exito: true,
            mensaje: `Mascota "${eliminada.nombre}" eliminada correctamente de MySQL.`,
            objetoEliminado: eliminada
        });
    } catch (error) {
        console.error('Error al eliminar mascota en MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al eliminar el registro de la base de datos."
        });
    }
});

// ==========================================
// ANÁLISIS ESTADÍSTICO DESDE MYSQL
// ==========================================
app.get('/api/mascotas-estadisticas/analisis', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM mascotas');
        const disponibles = rows.filter(m => m.estado === "disponible");

        const resumenNombres = rows.map(m => ({
            identificador: m.id_mascota,
            etiqueta: `${m.nombre} (${String(m.especie).toUpperCase()})`
        }));

        const conteoPorTamano = rows.reduce((acumulador, mascota) => {
            acumulador[mascota.tamano] = (acumulador[mascota.tamano] || 0) + 1;
            return acumulador;
        }, {});

        const existenGrandes = rows.some(m => m.tamano === "grande");

        return res.status(200).json({
            exito: true,
            analisisServidor: {
                totalRegistros: rows.length,
                totalDisponibles: disponibles.length,
                resumenNombres,
                conteoPorTamano,
                existenMascotasGrandes: existenGrandes
            }
        });
    } catch (error) {
        console.error('Error al generar estadísticas desde MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error al generar estadísticas desde la base de datos."
        });
    }
});

// ==========================================
// SOLICITUDES DE ADOPCIÓN EN MYSQL + INTEROPERABILIDAD (ACTIVIDAD 4)
// ==========================================
app.get('/api/solicitudes', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM solicitudes_adopcion ORDER BY id_solicitud DESC');
        const solicitudes = rows.map(formatearSolicitud);

        return res.status(200).json({
            exito: true,
            total: solicitudes.length,
            solicitudes
        });
    } catch (error) {
        console.error('Error al consultar solicitudes en MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al consultar las solicitudes de adopción."
        });
    }
});

app.post('/api/evaluar-solicitud', async (req, res) => {
    const { nombre, correo, telefono, vivienda, motivo, mascotaNombre, mascotaId } = req.body;

    if (!nombre || !correo || !telefono || !vivienda || !motivo) {
        return res.status(400).json({
            exito: false,
            mensaje: "Error en el servidor: Todos los campos de la solicitud son obligatorios."
        });
    }

    if (
        contieneCaracteresProhibidos(nombre) ||
        contieneCaracteresProhibidos(correo) ||
        contieneCaracteresProhibidos(motivo)
    ) {
        return res.status(400).json({
            exito: false,
            mensaje: "⚠️ Solicitud rechazada por el servidor: Se detectaron caracteres no permitidos."
        });
    }

    let recomendacionVivienda = "";
    let prioridadProceso = "normal";

    switch (String(vivienda).toLowerCase()) {
        case "casa":
            recomendacionVivienda = "🏡 Escenario ideal: Espacio óptimo para cualquier mascota.";
            prioridadProceso = "alta";
            break;
        case "departamento":
            recomendacionVivienda = "🏢 Escenario condicional: Se recomienda mascota de talla chica/mediana.";
            prioridadProceso = "media";
            break;
        case "terreno":
            recomendacionVivienda = "🌳 Escenario amplio disponible para perros activos.";
            prioridadProceso = "alta";
            break;
        default:
            recomendacionVivienda = "📋 Escenario estándar: Requiere evaluación presencial.";
            prioridadProceso = "baja";
            break;
    }

    const idMascotaValido = parsearIdValido(mascotaId);

    try {
        let mascotaIdFinal = null;
        let nombreMascotaFinal = mascotaNombre ? String(mascotaNombre).trim() : "Sin especificar";

        if (idMascotaValido) {
            const [mascotasEncontradas] = await db.query(
                'SELECT id_mascota, nombre FROM mascotas WHERE id_mascota = ?',
                [idMascotaValido]
            );
            if (mascotasEncontradas.length > 0) {
                mascotaIdFinal = mascotasEncontradas[0].id_mascota;
                if (!mascotaNombre) {
                    nombreMascotaFinal = mascotasEncontradas[0].nombre;
                }
            }
        }

        const [result] = await db.query(
            `INSERT INTO solicitudes_adopcion (
                id_mascota, mascota_nombre, nombre_solicitante, correo, telefono,
                vivienda, motivo, recomendacion, prioridad, estatus
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                mascotaIdFinal,
                nombreMascotaFinal,
                String(nombre).trim(),
                String(correo).trim(),
                String(telefono).trim(),
                String(vivienda).trim(),
                String(motivo).trim(),
                recomendacionVivienda,
                prioridadProceso,
                "Pendiente de revisión"
            ]
        );

        let interoperabilidad = {
            enviado: false,
            sistemaOrigen: "Backend Huellitas de Amor",
            sistemaDestino: INTEROP_ENDPOINT_URL
        };

        const payloadEnviado = {
            sistemaOrigen: "Huellitas de Amor",
            folioSolicitud: result.insertId,
            mascota: nombreMascotaFinal,
            solicitante: String(nombre).trim(),
            telefono: String(telefono).trim(),
            vivienda: String(vivienda).trim(),
            prioridad: prioridadProceso,
            evaluacion: recomendacionVivienda,
            fechaEnvio: new Date().toISOString()
        };

        try {
            const respuestaExt = await fetch(INTEROP_ENDPOINT_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payloadEnviado)
            });

            const datosRecibidos = await respuestaExt.json();

            interoperabilidad = {
                enviado: respuestaExt.ok,
                codigoHttp: respuestaExt.status,
                sistemaOrigen: "Backend Huellitas de Amor",
                sistemaDestino: INTEROP_ENDPOINT_URL,
                datosEnviados: payloadEnviado,
                datosRecibidos
            };
        } catch (errorInterop) {
            console.error("Error de interoperabilidad con servicio externo:", errorInterop);
            interoperabilidad = {
                enviado: false,
                sistemaOrigen: "Backend Huellitas de Amor",
                sistemaDestino: INTEROP_ENDPOINT_URL,
                datosEnviados: payloadEnviado,
                error: errorInterop.message
            };
        }

        return res.status(201).json({
            exito: true,
            mensaje: `¡Solicitud guardada con éxito para ${String(nombre).trim()}!`,
            detalles: {
                viviendaEvaluada: vivienda,
                recomendacion: recomendacionVivienda,
                prioridadTramite: prioridadProceso,
                idSolicitud: result.insertId
            },
            interoperabilidad
        });
    } catch (error) {
        console.error('Error al guardar solicitud en MySQL:', error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error en el servidor al registrar la solicitud en la base de datos."
        });
    }
});

app.use((req, res) => {
    res.status(404).json({ error: "Recurso no encontrado en el servidor de Huellitas de Amor" });
});

app.listen(PORT, () => {
    console.log(`Servidor backend corriendo en http://localhost:${PORT}`);
});