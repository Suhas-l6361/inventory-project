import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: 'inventory-db.cnawwwkeyq7q.ap-south-1.rds.amazonaws.com',
  user: 'admin',
  password: 'Inspire-edge-inventory',
  database: 'inventory',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 200,
  idleTimeout: 180000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0
});

pool.on('error', (err) => {
  console.error('[offer] Database pool error:', err);
});

export const checkConnection = async () => {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.ping();
    return true;
  } catch (error) {
    console.error('Database connection health check failed:', error);
    return false;
  } finally {
    if (connection) connection.release();
  }
};

export { pool };