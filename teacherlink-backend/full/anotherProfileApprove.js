import { pool } from './db.js'; // Assuming pool is exported from db.js

export const handler = async (event) => {
  const { httpMethod, body } = event;
  console.log('Event:', event);

  try {
    if (httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'Preflight request successful' }),
      };
    }

    switch (httpMethod) {
      case 'GET':
        return await getAllProfileApproved();
      case 'POST':
        return await createProfileApproved(body);
      case 'PUT':
        return await updateProfileApproved(body);
      case 'DELETE':
        return await deleteProfileApproved(body);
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

// ================== GET all ==================
const getAllProfileApproved = async () => {
  let connection;
  try {
    connection = await pool.getConnection();
    const [results] = await connection.query('SELECT * FROM profile_approved');

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify(results),
    };
  } catch (error) {
    console.error('Error fetching profile_approved:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// ================== POST (create only) ==================
const createProfileApproved = async (requestBody) => {
  console.log('Create ProfileApproved Body:', requestBody);
  let connection;
  try {
    connection = await pool.getConnection();
    const {
      firebase_uid,
      isApproved                = false,
      isRejected                = false,
      response                  = null,
      approved_by               = null,
      approval_email            = null,
      profile_updated           = false,
      education_updated         = false,
      additionalDetails_updated = false
    } = JSON.parse(requestBody);

    if (!firebase_uid) {
      throw new Error('Missing firebase_uid');
    }

    const sql = `
      INSERT INTO profile_approved
        (firebase_uid, isApproved, isRejected, response,
         approved_by, approval_email,
         profile_updated, education_updated, additionalDetails_updated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await connection.query(sql, [
      firebase_uid,
      isApproved,
      isRejected,
      response,
      approved_by,
      approval_email,
      profile_updated,
      education_updated,
      additionalDetails_updated
    ]);

    return {
      statusCode: 201,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Profile approval created successfully' }),
    };
  } catch (error) {
    console.error('Error creating profile_approved:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// ================== PUT (update or create) ==================
const updateProfileApproved = async (requestBody) => {
  console.log('Update ProfileApproved Body:', requestBody);
  let connection;
  try {
    connection = await pool.getConnection();
    const {
      firebase_uid,
      isApproved,
      isRejected,
      response,
      approved_by,
      approval_email,
      profile_updated,
      education_updated,
      additionalDetails_updated
    } = JSON.parse(requestBody);

    if (!firebase_uid) {
      throw new Error('Missing firebase_uid');
    }

    // dynamically collect only provided fields
    const updates = [];
    const values  = [];

    if (typeof isApproved !== 'undefined') {
      updates.push('isApproved = ?');
      values.push(isApproved);
    }
    if (typeof isRejected !== 'undefined') {
      updates.push('isRejected = ?');
      values.push(isRejected);
    }
    if (typeof response !== 'undefined') {
      updates.push('response = ?');
      values.push(response);
    }
    if (typeof approved_by !== 'undefined') {
      updates.push('approved_by = ?');
      values.push(approved_by);
    }
    if (typeof approval_email !== 'undefined') {
      updates.push('approval_email = ?');
      values.push(approval_email);
    }
    if (typeof profile_updated !== 'undefined') {
      updates.push('profile_updated = ?');
      values.push(profile_updated);
    }
    if (typeof education_updated !== 'undefined') {
      updates.push('education_updated = ?');
      values.push(education_updated);
    }
    if (typeof additionalDetails_updated !== 'undefined') {
      updates.push('additionalDetails_updated = ?');
      values.push(additionalDetails_updated);
    }

    if (updates.length === 0) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'No fields provided to update.' }),
      };
    }

    // always bump timestamps
    updates.push('updated_at = CURRENT_TIMESTAMP');
    updates.push('updated    = CURRENT_TIMESTAMP');

    const sql = `
      UPDATE profile_approved
      SET ${updates.join(', ')}
      WHERE firebase_uid = ?
    `;
    values.push(firebase_uid);

    const [result] = await connection.query(sql, values);

    if (result.affectedRows === 0) {
      // no existing record: create instead
      return await createProfileApproved(requestBody);
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Profile approval updated successfully' }),
    };
  } catch (error) {
    console.error('Error updating profile_approved:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// ================== DELETE (bulk by firebase_uid) ==================
const deleteProfileApproved = async (requestBody) => {
  console.log('Delete ProfileApproved Body:', requestBody);
  let connection;
  try {
    connection = await pool.getConnection();
    const uids = JSON.parse(requestBody); // Expecting an array of firebase_uid strings

    if (!Array.isArray(uids) || uids.length === 0) {
      throw new Error('Request body must be a non-empty array of firebase_uids');
    }

    const query = 'DELETE FROM profile_approved WHERE firebase_uid IN (?)';
    await connection.query(query, [uids]);

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Profile approvals deleted successfully' }),
    };
  } catch (error) {
    console.error('Error deleting profile_approved:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) connection.release();
  }
};
