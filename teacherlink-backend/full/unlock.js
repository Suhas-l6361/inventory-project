import { pool } from './db.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE'
};

const jsonRes = (status, payload) => ({
  statusCode: status,
  headers: corsHeaders,
  body: JSON.stringify(payload)
});

export const handler = async (event = {}) => {
  const { httpMethod, body } = event;

  try {
    switch (httpMethod) {
      case 'OPTIONS':
        return { statusCode: 204, headers: corsHeaders };

      case 'POST':
        return await getUnlockDetails(body);

      default:
        return jsonRes(405, { message: 'Method Not Allowed' });
    }
  } catch (err) {
    console.error('Handler error:', err);
    return jsonRes(500, { message: 'Internal Server Error', error: err.message });
  }
};

const getUnlockDetails = async (rawBody) => {
  console.log('Fetching Unlock Details');
  let rec;

  try {
    rec = JSON.parse(rawBody);
  } catch {
    return jsonRes(400, { message: 'Invalid JSON' });
  }

  const { firebase_uid } = rec;

  if (!firebase_uid) {
    return jsonRes(400, { message: 'firebase_uid is required' });
  }

  try {
    const connection = await pool.getConnection();
    const [results] = await connection.query("CALL unlock_details_sp(?)", [firebase_uid]);
    connection.release();

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(results[0][0] || [])  // SP returns nested arrays
    };

  } catch (error) {
    console.error('Error fetching unlock details:', error);
    return jsonRes(500, { message: 'Internal Server Error', error: error.message });
  }
};
