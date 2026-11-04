import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const isInsideDocker = process.env.IS_DOCKER === 'true' || process.env.DATABASE_URL?.includes('nbh_finance_db');

export const pool = mysql.createPool({
  host: isInsideDocker ? 'nbh_finance_db' : (process.env.DB_HOST || 'localhost'),
  port: isInsideDocker ? 3306 : Number(process.env.DB_PORT || 3308),
  user: process.env.DB_USER || 'narhbita_admin',
  password: process.env.DB_PASSWORD || 'NarhBitaSecure2026!',
  database: process.env.DB_NAME || 'narhbita_finance_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

export const query = async <T = any>(sql: string, params: any[] = []): Promise<T[]> => {
  const [rows] = await pool.query(sql, params);
  return rows as T[];
};

export const queryOne = async <T = any>(sql: string, params: any[] = []): Promise<T | null> => {
  const rows = await query<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
};

export const execute = async (sql: string, params: any[] = []): Promise<any> => {
  const [result] = await pool.execute(sql, params);
  return result;
};

export default { pool, query, queryOne, execute };
