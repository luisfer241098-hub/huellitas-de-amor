
const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const usarSSL = String(process.env.DB_SSL || '').toLowerCase() === 'true';

// Configuración del Pool de conexiones para reutilizar enlaces con MySQL / TiDB Cloud
const pool = mysql.createPool({
    host: process.env.DB_HOST ,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER ,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4',
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT) || 20000,
    ...(usarSSL ? { ssl: { rejectUnauthorized: true } } : {})
});

// Función para comprobar que el Backend puede conectarse a la base de datos
const comprobarConexion = async () => {
    try {
        const conexion = await pool.getConnection();
        console.log(
            `✅ Conexión establecida (${usarSSL ? 'TLS/SSL' : 'sin SSL'}) -> Host: "${process.env.DB_HOST || '127.0.0.1'}" | BD: "${process.env.DB_NAME || process.env.DB_DATABASE || 'huellitas_amor_db'}"`
        );
        conexion.release();
    } catch (error) {
        console.error('❌ Error al conectar el Backend con la base de datos:', error.message);
        console.error('Revisa DB_HOST, DB_PORT, DB_USER (con prefijo en TiDB), DB_PASSWORD, DB_NAME y DB_SSL en .env.');
    }
};

comprobarConexion();

// Manejo de errores inesperados en conexiones inactivas del pool
pool.on('error', (err) => {
    console.error('⚠️ Error inesperado en el pool de conexiones:', err.message);
});

module.exports = pool;