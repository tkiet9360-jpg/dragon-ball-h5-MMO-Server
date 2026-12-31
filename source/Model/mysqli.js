const mysql = require('mysql2');

const sslEnabled = String(process.env.DB_SSL || 'true').toLowerCase() !== 'false';
const connectionLimit = Math.max(2, Math.min(20, Number(process.env.DB_POOL_SIZE || 10)));

const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    allowPublicKeyRetrieval: true,
    connectTimeout: 20000,
    waitForConnections: true,
    connectionLimit,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    ...(sslEnabled ? { ssl: {} } : {}),
});

// A single mysql2 connection is dropped by the provider after idle periods.
// A pool replaces lost connections automatically and prevents one stale
// socket from taking down every game worker.
pool.getConnection((err, connection) => {
    if (err) {
        console.error('MySQL initial connection failed:', err.code || err.message);
        process.exit(1);
        return;
    }
    console.log('MySQL pool connected successfully');
    connection.release();
});

module.exports = pool;
