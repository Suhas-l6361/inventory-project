import { pool } from './db.js';
import crypto from 'crypto';

// ======== LAMBDA HANDLER ========
export const handler = async (event) => {
  const { httpMethod, body, queryStringParameters, path } = event;
  console.log('Incoming Event:', event);

  // Handle OPTIONS request for CORS preflight
  if (httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'CORS OK' })
    };
  }

  try {
    if (
      httpMethod === 'DELETE' &&
      (path?.toLowerCase().endsWith('/expired') || queryStringParameters?.expired === '1')
    ) {
      return await deleteExpiredCoupons();
    }

    switch (httpMethod) {
      case 'GET':
        return await getCoupon(event);
      case 'POST':
        return await insertCoupons(body);
      case 'PUT':
        return await updateCoupon(body);
      case 'DELETE':
        return await deleteCoupon(body);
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

// Helper: Generate unique 10-char alphanumeric code
function generateCouponCode() {
  return crypto.randomBytes(6)
    .toString('base64')
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 10);
}

// ======== INSERT COUPONS ========
const insertCoupons = async (requestBody) => {
  console.log('Insert Coupon Body:', requestBody);
  let connection;

  try {
    connection = await pool.getConnection();
    const record = typeof requestBody === 'string' ? JSON.parse(requestBody) : requestBody;
    const {
      user_type,
      coupon_type,
      manual_coupon,
      coupon_feature,
      coin_value,
      coupon_generated,
      valid_from,
      valid_to,
      coin_expiry
    } = record;

    if (
      !user_type ||
      !coupon_type ||
      !coupon_feature ||
      !coin_value ||
      !coupon_generated ||
      !valid_from ||
      !valid_to ||
      !coin_expiry
    ) {
      throw new Error('Missing required fields');
    }
    if (typeof coupon_generated !== 'number' || coupon_generated < 1) {
      throw new Error('coupon_generated must be a positive integer');
    }

    const created_at = new Date()
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');

    const insertedCoupons = [];

    if (coupon_type === 'Random') {
      const existing = new Set();
      const batch = [];

      for (let i = 0; i < coupon_generated; i++) {
        let code;
        do {
          code = generateCouponCode();
        } while (existing.has(code));
        existing.add(code);

        batch.push([
          code,
          user_type,
          coupon_type,
          null,
          coupon_feature,
          coin_value,
          coupon_generated,
          valid_from,
          valid_to,
          created_at,
          coin_expiry
        ]);

        insertedCoupons.push({
          coupon_code: code,
          user_type,
          coupon_type,
          manual_coupon: null,
          coupon_feature,
          coin_value,
          coupon_generated,
          valid_from,
          valid_to,
          coin_expiry,
          created_at
        });
      }

      await connection.query(
        `INSERT INTO couponGeneration
           (coupon_code,user_type,coupon_type,manual_coupon,coupon_feature,
            coin_value,coupon_generated,valid_from,valid_to,created_at,coin_expiry)
         VALUES ?`,
        [batch]
      );

    } else if (coupon_type === 'Manual') {
      if (!manual_coupon || manual_coupon.length < 1 || manual_coupon.length > 20) {
        throw new Error('manual_coupon must be a unique 1-20 character alphanumeric string');
      }
      const [exists] = await connection.query(
        'SELECT 1 FROM couponGeneration WHERE coupon_code = ? AND user_type = ?',
        [manual_coupon, user_type]
      );
      if (exists.length) {
        throw new Error(`manual_coupon already exists for user_type: ${user_type}`);
      }

      await connection.query(
        `INSERT INTO couponGeneration
           (coupon_code, user_type, coupon_type, manual_coupon, coupon_feature,
            coin_value, coupon_generated, valid_from, valid_to, created_at, coin_expiry)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          manual_coupon,
          user_type,
          coupon_type,
          manual_coupon,
          coupon_feature,
          coin_value,
          coupon_generated,
          valid_from,
          valid_to,
          created_at,
          coin_expiry
        ]
      );

      insertedCoupons.push({
        coupon_code: manual_coupon,
        user_type,
        coupon_type,
        manual_coupon,
        coupon_feature,
        coin_value,
        coupon_generated,
        valid_from,
        valid_to,
        coin_expiry,
        created_at
      });

    } else {
      throw new Error('Invalid coupon_type');
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Coupon(s) created successfully',
        coupons: insertedCoupons
      }),
    };

  } catch (error) {
    console.error('Error inserting coupon:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// ======== UPDATE COUPON ========
const updateCoupon = async (requestBody) => {
  console.log('Update Coupon Body:', requestBody);
  let connection;

  try {
    connection = await pool.getConnection();
    const record = typeof requestBody === 'string' ? JSON.parse(requestBody) : requestBody;
    const { coupon_code, user_type, coupon_feature, coin_value, valid_from, valid_to, coin_expiry } = record;

    if (!coupon_code) {
      throw new Error('coupon_code is required to update');
    }

    const fields = [];
    const params = [];

    if (user_type) {
      fields.push('user_type = ?');
      params.push(user_type);
    }
    if (coupon_feature) {
      fields.push('coupon_feature = ?');
      params.push(coupon_feature);
    }
    if (coin_value) {
      fields.push('coin_value = ?');
      params.push(coin_value);
    }
    if (valid_from) {
      fields.push('valid_from = ?');
      params.push(valid_from);
    }
    if (valid_to) {
      fields.push('valid_to = ?');
      params.push(valid_to);
    }
    if (coin_expiry) {
      fields.push('coin_expiry = ?');
      params.push(coin_expiry);
    }

    if (!fields.length) {
      throw new Error('No updatable fields provided');
    }

    params.push(coupon_code);
    const sql = `UPDATE couponGeneration SET ${fields.join(', ')} WHERE coupon_code = ?`;
    const [result] = await connection.query(sql, params);

    if (result.affectedRows === 0) {
      return {
        statusCode: 404,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'Coupon not found' }),
      };
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Coupon updated successfully',
        updatedFields: record
      }),
    };

  } catch (error) {
    console.error('Error updating coupon:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// ======== GET COUPONS ========
const getCoupon = async (event) => {
  let connection;
  try {
    connection = await pool.getConnection();
    const { firebase_uid, user_type, coupon_code, coin_value, admin } = event.queryStringParameters || {};

    // Admin can fetch all coupons
    if (admin === 'true' || admin === '1') {
      let sql = 'SELECT * FROM couponGeneration';
      const params = [];

      const conditions = [];
      if (coupon_code) {
        conditions.push('coupon_code = ?');
        params.push(coupon_code);
      }
      if (user_type) {
        conditions.push('user_type = ?');
        params.push(user_type);
      }
      if (coin_value) {
        conditions.push('coin_value = ?');
        params.push(coin_value);
      }
      if (firebase_uid) {
        conditions.push('firebase_uid = ?');
        params.push(firebase_uid);
      }
      
      if (conditions.length > 0) {
        sql += ' WHERE ' + conditions.join(' AND ');
      }

      sql += (params.length ? ' AND' : ' WHERE') + ' valid_to >= CURDATE()';

      const [results] = await connection.query(sql, params);
      connection.release();
      return {
        statusCode: 200,
        headers: corsHeaders(),
        body: JSON.stringify(results),
      };
    }

    // Regular user fetch - can search by firebase_uid, coupon_code, and/or coin_value
    let sql = 'SELECT * FROM couponGeneration WHERE valid_to >= CURDATE()';
    const params = [];
    const conditions = [];

    if (firebase_uid) {
      conditions.push('firebase_uid = ?');
      params.push(firebase_uid);
    }
    if (coupon_code) {
      conditions.push('coupon_code = ?');
      params.push(coupon_code);
    }
    if (coin_value) {
      conditions.push('coin_value = ?');
      params.push(coin_value);
    }
    if (user_type) {
      conditions.push('user_type = ?');
      params.push(user_type);
    }

    if (conditions.length > 0) {
      sql += ' AND ' + conditions.join(' AND ');
    }

    const [results] = await connection.query(sql, params);
    connection.release();

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify(results),
    };
  } catch (error) {
    console.error('Error fetching coupon:', error);
    if (connection) connection.release();
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  }
};

// ======== DELETE COUPONS ========
const deleteCoupon = async (requestBody) => {
  let connection;
  try {
    connection = await pool.getConnection();
    const { coupon_codes } = JSON.parse(requestBody);

    if (!Array.isArray(coupon_codes) || !coupon_codes.length) {
      throw new Error('Missing or invalid coupon_codes');
    }

    await connection.query(
      'DELETE FROM couponGeneration WHERE coupon_code IN (?)',
      [coupon_codes]
    );

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Coupon(s) deleted successfully' }),
    };
  } catch (error) {
    console.error('Error deleting coupon:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// ======== DELETE EXPIRED COUPONS ========
const deleteExpiredCoupons = async () => {
  let connection;
  try {
    connection = await pool.getConnection();
    const [res] = await connection.query(
      'DELETE FROM couponGeneration WHERE valid_to < CURDATE()'
    );

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Expired coupons deleted',
        deletedCount: res.affectedRows
      }),
    };
  } catch (error) {
    console.error('Error deleting expired coupons:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};
