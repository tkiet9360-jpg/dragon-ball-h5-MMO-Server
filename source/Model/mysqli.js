let mysql = require('mysql2');

const sslEnabled = String(process.env.DB_SSL || 'true').toLowerCase() !== 'false';

let con = mysql.createConnection({
	host: process.env.DB_HOST || '127.0.0.1',
	port: Number(process.env.DB_PORT || 3306),
	user: process.env.DB_USER,
	password: process.env.DB_PASS,
	database: process.env.DB_NAME,
	allowPublicKeyRetrieval: true,
	connectTimeout: 20000,
	...(sslEnabled ? { ssl: {} } : {}),
});

con.connect(function(err) {
	if (err) {
		console.error('MySQL connection failed:', err.code || err.message);
		process.exit(1);
	}
	console.log('MySQL connected successfully');
});

module.exports = con;
