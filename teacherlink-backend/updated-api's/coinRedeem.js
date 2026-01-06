import { pool } from './db.js';

// Utility: CORS headers
function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE'
  };
}

function toBoolInt(v) {
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v === 1 ? 1 : 0;
  if (typeof v === "string") return v === "1" || v.toLowerCase() === "true" ? 1 : 0;
  return 0;
}

// Utility: Check if redeem_valid is expired and auto-update coin_value to 0
async function checkAndUpdateExpiredRedeem(conn, firebase_uid) {
  try {
    const [rows] = await conn.query(
      'SELECT coin_value, coupon_code, redeem_valid FROM reddemGeneral WHERE firebase_uid = ? AND redeem_valid IS NOT NULL',
      [firebase_uid]
    );
    
    if (rows.length > 0) {
      const currentDate = new Date();
      const redeemValidDate = new Date(rows[0].redeem_valid);
      
      // If current date is greater than redeem_valid and coin_value is not 0
      if (currentDate > redeemValidDate && rows[0].coin_value !== 0) {
        console.log(`🔄 Auto-updating expired redeem for ${firebase_uid}: coin_value from ${rows[0].coin_value} to 0, coupon_code to null`);
        await conn.query(
          'UPDATE reddemGeneral SET coin_value = 0, coupon_code = NULL WHERE firebase_uid = ?',
          [firebase_uid]
        );
        return true; // Indicates an update was made
      }
    }
    return false; // No update needed
  } catch (error) {
    console.error('Error in checkAndUpdateExpiredRedeem:', error);
    return false;
  }
}

// Utility: Check and update ALL expired redeems in the database
async function checkAndUpdateAllExpiredRedeems(conn) {
  try {
    console.log('🔍 Checking for expired redeems...');
    console.log('🔍 Current time:', new Date().toISOString());
    
    const [rows] = await conn.query(
      'SELECT firebase_uid, coin_value, coupon_code, redeem_valid FROM reddemGeneral WHERE redeem_valid IS NOT NULL AND redeem_valid < NOW() AND coin_value != 0'
    );
    
    console.log(`🔍 Found ${rows.length} records with redeem_valid < NOW() and coin_value != 0`);
    
    if (rows.length > 0) {
      console.log(`🔄 Found ${rows.length} expired redeems to update`);
      for (const row of rows) {
        console.log(`🔄 Updating expired redeem for ${row.firebase_uid}: coin_value from ${row.coin_value} to 0, coupon_code to null (expired: ${row.redeem_valid})`);
        await conn.query(
          'UPDATE reddemGeneral SET coin_value = 0, coupon_code = NULL WHERE firebase_uid = ?',
          [row.firebase_uid]
        );
      }
      return rows.length; // Number of records updated
    } else {
      console.log('✅ No expired redeems found');
      return 0;
    }
  } catch (error) {
    console.error('Error in checkAndUpdateAllExpiredRedeems:', error);
    return 0;
  }
}

export const handler = async (event) => {
  const { httpMethod, body, queryStringParameters } = event;
  console.log('Event received:', event);

  try {
    switch (httpMethod) {
      case 'GET':
        return await getGeneral(queryStringParameters);
      case 'POST':
        return await createGeneral(body);
      case 'PUT':
        return await updateGeneral(body);
      case 'DELETE':
        return await deleteGeneral(body);
      case 'OPTIONS':
        // Pre-flight request for CORS
        return { statusCode: 200, headers: corsHeaders(), body: '' };
      default:
        return {
          statusCode: 405,
          headers: corsHeaders(),
          body: JSON.stringify({ message: 'Method Not Allowed' })
        };
    }
  } catch (error) {
    console.error('Top-level handler error:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

// CREATE
const createGeneral = async (requestBody) => {
  let conn;
  try {
    const data = typeof requestBody === 'string' ? JSON.parse(requestBody) : requestBody;
    console.log('Parsed POST data:', data);

    const {
      firebase_uid, coupon_code = '', coin_value,
      valid_from, valid_to, redeem_at = null, redeem_valid = null,
      is_coupon = false, is_refer = false, is_razor_pay = false,
      sended_by = '', sended_email = ''
    } = data;

    if (!firebase_uid || coin_value == null || !valid_from || !valid_to) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'Missing required fields' })
      };
    }

    // Validate coin_value is not negative
    if (coin_value < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'coin_value cannot be negative' })
      };
    }

    conn = await pool.getConnection();

    // Check and update ALL expired redeems before processing
    await checkAndUpdateAllExpiredRedeems(conn);

    // Check if valid_to is expired and adjust coin_value accordingly
    let finalCoinValue = coin_value;
    let finalCouponCode = coupon_code;
    
    const currentDate = new Date();
    const validToDate = new Date(valid_to);
    
    // If valid_to is expired, set coin_value to 0
    if (currentDate > validToDate) {
      finalCoinValue = 0;
      finalCouponCode = null;
      console.log(`🔄 Setting coin_value to 0 and coupon_code to null for expired valid_to: ${valid_to}`);
    }
    
    // Check if redeem_valid is expired and adjust coin_value accordingly
    if (redeem_valid) {
      const redeemValidDate = new Date(redeem_valid);
      if (currentDate > redeemValidDate) {
        finalCoinValue = 0;
        finalCouponCode = null;
        console.log(`🔄 Setting coin_value to 0 and coupon_code to null for expired redeem_valid: ${redeem_valid}`);
      }
    }

    const sql = `
      INSERT INTO reddemGeneral (
        firebase_uid, coupon_code, coin_value, valid_from, valid_to,
        redeem_at, redeem_valid,
        is_coupon, is_refer, is_razor_pay, sended_by, sended_email
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE 
        coin_value = VALUES(coin_value),
        valid_from = VALUES(valid_from),
        valid_to = VALUES(valid_to),
        redeem_at = VALUES(redeem_at),
        redeem_valid = VALUES(redeem_valid),
        is_coupon = VALUES(is_coupon),
        is_refer = VALUES(is_refer),
        is_razor_pay = VALUES(is_razor_pay),
        sended_by = VALUES(sended_by),
        sended_email = VALUES(sended_email)
    `;

    const params = [
      firebase_uid, finalCouponCode, finalCoinValue, valid_from, valid_to,
      redeem_at, redeem_valid,
      toBoolInt(is_coupon), toBoolInt(is_refer), toBoolInt(is_razor_pay),
      sended_by, sended_email
    ];

    await conn.query(sql, params);
    return {
      statusCode: 201,
      headers: corsHeaders(),
      body: JSON.stringify({ 
        message: 'Record created/updated successfully',
        coin_value_used: finalCoinValue,
        was_expired: finalCoinValue !== coin_value
      })
    };
  } catch (error) {
    console.error('CREATE error:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Create failed', error: error.message })
    };
  } finally {
    if (conn) conn.release();
  }
};

// UPDATE
const updateGeneral = async (requestBody) => {
  let conn;
  try {
    const data = typeof requestBody === 'string' ? JSON.parse(requestBody) : requestBody;
    console.log('Parsed PUT data:', data);

    const {
      firebase_uid, coupon_code = null, coin_value,
      valid_from = null, valid_to = null, redeem_at = null, redeem_valid = null,
      is_coupon = false, is_refer = false, is_razor_pay = false,
      sended_by = '', sended_email = ''
    } = data;

    if (!firebase_uid || coin_value == null) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'firebase_uid and coin_value are required for update' })
      };
    }

    // Validate coin_value is not negative
    if (coin_value < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'coin_value cannot be negative' })
      };
    }

    conn = await pool.getConnection();

    // Check and auto-update expired redeems before processing the update
    await checkAndUpdateAllExpiredRedeems(conn);
    await checkAndUpdateExpiredRedeem(conn, firebase_uid);

    // Check if valid_to is expired and adjust coin_value accordingly
    let finalCoinValue = coin_value;
    const currentDate = new Date();
    
    if (valid_to) {
      const validToDate = new Date(valid_to);
      if (currentDate > validToDate) {
        finalCoinValue = 0;
        console.log(`🔄 Setting coin_value to 0 for expired valid_to: ${valid_to}`);
      }
    }
    
    // Check if redeem_valid is expired and adjust coin_value accordingly
    if (redeem_valid) {
      const redeemValidDate = new Date(redeem_valid);
      if (currentDate > redeemValidDate) {
        finalCoinValue = 0;
        console.log(`🔄 Setting coin_value to 0 for expired redeem_valid: ${redeem_valid}`);
      }
    }

    // Build dynamic SET clause for only the fields provided (but always update coin_value)
    const setClauses = [
      'coin_value = ?'
    ];
    const params = [finalCoinValue];

    // Optionally update more fields if provided
    if (coupon_code !== null) { setClauses.push('coupon_code = ?'); params.push(coupon_code); }
    if (valid_from !== null) { setClauses.push('valid_from = ?'); params.push(valid_from); }
    if (valid_to !== null) { setClauses.push('valid_to = ?'); params.push(valid_to); }
    if (redeem_at !== null) { setClauses.push('redeem_at = ?'); params.push(redeem_at); }
    if (redeem_valid !== null) { 
      setClauses.push('redeem_valid = ?'); 
      params.push(redeem_valid);
      // If redeem_valid is expired, also set coupon_code to null
      if (finalCoinValue === 0) {
        setClauses.push('coupon_code = NULL');
        console.log(`🔄 Also setting coupon_code to null for expired redeem_valid`);
      }
    }
    setClauses.push('is_coupon = ?'); params.push(toBoolInt(is_coupon));
    setClauses.push('is_refer = ?'); params.push(toBoolInt(is_refer));
    setClauses.push('is_razor_pay = ?'); params.push(toBoolInt(is_razor_pay));
    setClauses.push('sended_by = ?'); params.push(sended_by);
    setClauses.push('sended_email = ?'); params.push(sended_email);

    const sql = `
      UPDATE reddemGeneral
      SET ${setClauses.join(', ')}
      WHERE firebase_uid = ?
    `;
    params.push(firebase_uid);

    console.log('SQL:', sql);
    console.log('Params:', params);

    const [result] = await conn.query(sql, params);

    if (result.affectedRows === 0) {
      return {
        statusCode: 404,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'Record not found for update' })
      };
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ 
        message: 'Record updated successfully',
        coin_value_used: finalCoinValue,
        was_expired: finalCoinValue !== coin_value
      })
    };
  } catch (error) {
    console.error('UPDATE error:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Update failed', error: error.message })
    };
  } finally {
    if (conn) conn.release();
  }
};

// GET
const getGeneral = async (qs) => {
  let conn;
  try {
    conn = await pool.getConnection();
    
    // Clean up expired coupons
    await conn.query('DELETE FROM reddemGeneral WHERE valid_to < CURRENT_DATE');
    
    // Check and update ALL expired redeems automatically
    const updatedCount = await checkAndUpdateAllExpiredRedeems(conn);
    if (updatedCount > 0) {
      console.log(`✅ Auto-updated ${updatedCount} expired redeems`);
    }

    const firebase_uid = qs?.firebase_uid;
    const coupon_code = qs?.coupon_code;
    const coin_value = qs?.coin_value;
    const admin = qs?.admin;

    // Admin can fetch all records
    if (admin === 'true' || admin === '1') {
      let sql = 'SELECT * FROM reddemGeneral';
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
      
      if (conditions.length > 0) {
        sql += ' WHERE ' + conditions.join(' AND ');
      }

      const [rows] = await conn.query(sql, params);
      conn.release();
      return {
        statusCode: 200,
        headers: corsHeaders(),
        body: JSON.stringify(rows)
      };
    }

    // Regular user fetch - can search by firebase_uid, coupon_code, and/or coin_value
    // Auto-update expired redeems for the specific user if firebase_uid is provided
    if (firebase_uid) {
      await checkAndUpdateExpiredRedeem(conn, firebase_uid);
    }

    let sql = 'SELECT * FROM reddemGeneral';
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

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }

    const [rows] = await conn.query(sql, params);
    conn.release();
    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify(rows)
    };
  } catch (error) {
    console.error('GET error:', error);
    if (conn) conn.release();
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Fetch failed', error: error.message })
    };
  }
};

// DELETE
const deleteGeneral = async (requestBody) => {
  let conn;
  try {
    const uids = typeof requestBody === 'string' ? JSON.parse(requestBody) : requestBody;

    if (!Array.isArray(uids) || uids.length === 0) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'Provide an array of firebase_uid values to delete' })
      };
    }

    conn = await pool.getConnection();
    await conn.query('DELETE FROM reddemGeneral WHERE firebase_uid IN (?)', [uids]);
    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Record(s) deleted successfully' })
    };
  } catch (error) {
    console.error('DELETE error:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Delete failed', error: error.message })
    };
  } finally {
    if (conn) conn.release();
  }
};
