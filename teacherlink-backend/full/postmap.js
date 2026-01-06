import { pool } from './db.js'; // Assuming pool is exported from db.js

export const handler = async (event) => {
  const { httpMethod, body, queryStringParameters } = event;
  console.log('Event:', event);

  try {
    switch (httpMethod) {
      case 'OPTIONS':
        return { statusCode: 204, headers: corsHeaders() };
      case 'GET':
        return await getLocations(queryStringParameters);
      case 'POST':
      case 'PUT':
        return await upsertLocation(body);
      case 'DELETE':
        return await deleteLocations(body);
      default:
        return {
          statusCode: 405,
          headers: corsHeaders(),
          body: JSON.stringify({ message: 'Method Not Allowed' }),
        };
    }
  } catch (error) {
    console.error('Error handling request:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message,
      }),
    };
  }
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  };
}

// ================== UPSERT (POST/PUT /location) ==================
const upsertLocation = async (requestBody) => {
  console.log('Upsert Location Body:', requestBody);
  const record = JSON.parse(requestBody);
  const { firebase_uid, location, latitude, langitude } = record;

  if (!firebase_uid) {
    return {
      statusCode: 400,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Missing firebase_uid' }),
    };
  }

  try {
    const connection = await pool.getConnection();
    const sql = `
      INSERT INTO postLocation (firebase_uid, location, latitude, langitude)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        location  = VALUES(location),
        latitude  = VALUES(latitude),
        langitude = VALUES(langitude)
    `;
    await connection.query(sql, [firebase_uid, location, latitude, langitude]);
    connection.release();

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Location saved successfully' }),
    };
  } catch (error) {
    console.error('Error upserting location:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message,
      }),
    };
  }
};

// ================== GET (GET /location) ==================
const getLocations = async (qs) => {
  console.log('Get Locations QP:', qs);
  try {
    const connection = await pool.getConnection();
    let query = 'SELECT * FROM postLocation';
    const params = [];

    if (qs && qs.firebase_uid) {
      query += ' WHERE firebase_uid = ?';
      params.push(qs.firebase_uid);
    }

    const [results] = await connection.query(query, params);
    connection.release();

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify(results),
    };
  } catch (error) {
    console.error('Error fetching locations:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message,
      }),
    };
  }
};

// ================== DELETE (DELETE /location) ==================
const deleteLocations = async (requestBody) => {
  console.log('Delete Locations Body:', requestBody);
  let uids;
  try {
    uids = JSON.parse(requestBody);
  } catch {
    return {
      statusCode: 400,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Invalid request body' }),
    };
  }

  if (!Array.isArray(uids) || uids.length === 0) {
    return {
      statusCode: 400,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Provide an array of firebase_uids' }),
    };
  }

  try {
    const connection = await pool.getConnection();
    const sql = 'DELETE FROM postLocation WHERE firebase_uid IN (?)';
    await connection.query(sql, [uids]);
    connection.release();

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Locations deleted successfully' }),
    };
  } catch (error) {
    console.error('Error deleting locations:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message,
      }),
    };
  }
};
