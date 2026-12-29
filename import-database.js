const fs = require("fs");
const mysql = require("mysql2/promise");

async function main() {
  const url = process.env.MYSQL_URL;
  if (!url) throw new Error("MYSQL_URL is missing");
  const sql = fs.readFileSync(require("path").join(__dirname, "database.sql"), "utf8");
  const connection = await mysql.createConnection({ uri: url, multipleStatements: true, charset: "utf8mb4" });
  try {
    console.log("Connected to Railway MySQL; importing database.sql (" + sql.length + " characters).");
    await connection.query(sql);
    const [rows] = await connection.query("SHOW TABLES");
    console.log("IMPORT_OK tables=" + rows.length);
    console.log(rows.map(r => Object.values(r)[0]).join(", "));
  } finally {
    await connection.end();
  }
}

main().catch(err => { console.error("IMPORT_FAILED:", err.message); process.exit(1); });
