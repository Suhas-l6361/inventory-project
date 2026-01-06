import { pool } from './db.js';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

// Helper: Clean query parameters
const cleanParam = (param) => {
  if (!param) return param;
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

// Main handler
export const handler = async (event) => {
  console.log('Incoming request - httpMethod:', event.httpMethod);
  console.log('Incoming request - path:', event.path);
  console.log('Incoming request - body type:', typeof event.body);
  console.log('Incoming request - body:', event.body);
  const { httpMethod, body, queryStringParameters, path, pathParameters } = event;
  
  // Parse body if it's a string (AWS Lambda sends body as string)
  // API Gateway may send body as string or already parsed object
  let parsedBody = null;
  if (body) {
    try {
      if (typeof body === 'string') {
        // Try to parse as JSON
        parsedBody = JSON.parse(body);
      } else if (typeof body === 'object') {
        // Already an object
        parsedBody = body;
      } else {
        console.error('Unexpected body type:', typeof body);
        parsedBody = null;
      }
    } catch (e) {
      console.error('Error parsing body:', e, 'Body content:', body);
      parsedBody = null;
    }
  } else {
    console.warn('Body is null or undefined');
  }
  
  console.log('Parsed body:', parsedBody);

  // Handle OPTIONS request for CORS preflight
  if (httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'CORS OK' })
    };
  }

  try {
    switch (httpMethod) {
      case 'GET':
        return await getVendors(queryStringParameters);
      case 'POST':
        return await createVendor(parsedBody || body);
      case 'PUT':
        return await updateVendor(parsedBody || body);
      case 'DELETE':
        return await deleteVendor(parsedBody || body);
      default:
        return {
          statusCode: 405,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Method Not Allowed' })
        };
    }
  } catch (error) {
    console.error('Error handling request:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** GET - Fetch vendors (filtered by id, phone, name, or insti_id) */
const getVendors = async (queryStringParameters) => {
  console.log('getVendors called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Must have at least one filter parameter
    const id = params.id ? cleanParam(params.id) : null;
    const phone = params.phone ? cleanParam(params.phone) : null;
    const name = params.name ? cleanParam(params.name) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, name, contact_person, email, phone, city, gst_number, pan_number, status, bank_name, account_holder_name, account_number, ifsc_code, account_type, upi_id, address, create_at FROM vendors WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (phone) {
      query += ' AND phone = ?';
      queryParams.push(phone);
    }
    
    if (name) {
      query += ' AND name LIKE ?';
      queryParams.push(`%${name}%`);
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    // If no filters provided, return error
    if (queryParams.length === 0) {
      connection.release();
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'Parameter required' 
        })
      };
    }
    
    query += ' ORDER BY create_at DESC';
    
    console.log('Executing query:', query);
    console.log('With params:', JSON.stringify(queryParams));
    
    const [results] = await connection.execute(query, queryParams);
    
    console.log('Query returned', results.length, 'results');
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(results)
    };
  } catch (error) {
    console.error('Error in getVendors:', error);
    console.error('Error stack:', error.stack);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      })
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (releaseError) {
        console.error('Error releasing connection:', releaseError);
      }
    }
  }
};

/** POST - Create vendor */
const createVendor = async (body) => {
  let connection;
  try {
    const vendorData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating vendor with data:', vendorData);
    
    // Required fields validation
    const requiredFields = ['name', 'email', 'phone', 'city', 'address'];
    const missingFields = requiredFields.filter(field => !vendorData[field]);
    
    if (missingFields.length > 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'Missing required fields', 
          missingFields 
        })
      };
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(vendorData.email)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid email format' })
      };
    }
    
    // Validate phone (should be numeric)
    if (isNaN(vendorData.phone) || vendorData.phone.toString().length < 10) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid phone number' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if email already exists
    const [emailCheck] = await connection.execute(
      'SELECT id FROM vendors WHERE email = ?',
      [vendorData.email]
    );
    
    if (emailCheck.length > 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 409,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Email already exists' })
      };
    }
    
    // Check if phone already exists
    const [phoneCheck] = await connection.execute(
      'SELECT id FROM vendors WHERE phone = ?',
      [vendorData.phone]
    );
    
    if (phoneCheck.length > 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 409,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Phone number already exists' })
      };
    }
    
    // Get insti_id from vendorData (optional, can be empty/null)
    let insti_id = vendorData.insti_id && vendorData.insti_id.trim() 
      ? vendorData.insti_id.trim() 
      : null;
    
    // If insti_id is provided, check if it's unique
    if (insti_id && insti_id.length > 0) {
      const [instiCheck] = await connection.execute(
        'SELECT id FROM vendors WHERE insti_id = ?',
        [insti_id]
      );
      
      if (instiCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Institution ID already exists' })
        };
      }
    }
    
    // Insert vendor
    const insertQuery = `
      INSERT INTO vendors 
      (insti_id, name, contact_person, email, phone, city, gst_number, pan_number, status, 
       bank_name, account_holder_name, account_number, ifsc_code, account_type, upi_id, address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const insertParams = [
      insti_id,
      vendorData.name,
      vendorData.contact_person || null,
      vendorData.email,
      parseInt(vendorData.phone),
      vendorData.city,
      vendorData.gst_number || null,
      vendorData.pan_number || null,
      vendorData.status || 'active',
      vendorData.bank_name || null,
      vendorData.account_holder_name || null,
      vendorData.account_number ? parseInt(vendorData.account_number) : null,
      vendorData.ifsc_code || null,
      vendorData.account_type || null,
      vendorData.upi_id || null,
      vendorData.address
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Vendor created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        name: vendorData.name,
        email: vendorData.email
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating vendor:', error);
    
    // Handle duplicate key errors
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.message.includes('insti_id')) {
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Institution ID already exists' })
        };
      }
      if (error.message.includes('email')) {
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Email already exists' })
        };
      }
      if (error.message.includes('phone')) {
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Phone number already exists' })
        };
      }
    }
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update vendor */
const updateVendor = async (body) => {
  let connection;
  try {
    const vendorData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating vendor with data:', vendorData);
    
    // Must have id or insti_id to identify the vendor
    if (!vendorData.insti_id && !vendorData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update vendor' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if vendor exists
    const identifier = vendorData.insti_id || vendorData.id;
    const identifierField = vendorData.insti_id ? 'insti_id' : 'id';
    
    const [existingVendor] = await connection.execute(
      `SELECT * FROM vendors WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingVendor.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Vendor not found' })
      };
    }
    
    // If email is being updated, check if new email already exists
    if (vendorData.email && vendorData.email !== existingVendor[0].email) {
      const [emailCheck] = await connection.execute(
        'SELECT id FROM vendors WHERE email = ? AND id != ?',
        [vendorData.email, existingVendor[0].id]
      );
      
      if (emailCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Email already exists' })
        };
      }
    }
    
    // If phone is being updated, check if new phone already exists
    if (vendorData.phone && vendorData.phone !== existingVendor[0].phone) {
      const [phoneCheck] = await connection.execute(
        'SELECT id FROM vendors WHERE phone = ? AND id != ?',
        [vendorData.phone, existingVendor[0].id]
      );
      
      if (phoneCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Phone number already exists' })
        };
      }
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (vendorData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(vendorData.insti_id);
    }
    if (vendorData.name !== undefined) {
      updateFields.push('name = ?');
      updateParams.push(vendorData.name);
    }
    if (vendorData.contact_person !== undefined) {
      updateFields.push('contact_person = ?');
      updateParams.push(vendorData.contact_person);
    }
    if (vendorData.email !== undefined) {
      updateFields.push('email = ?');
      updateParams.push(vendorData.email);
    }
    if (vendorData.phone !== undefined) {
      updateFields.push('phone = ?');
      updateParams.push(parseInt(vendorData.phone));
    }
    if (vendorData.city !== undefined) {
      updateFields.push('city = ?');
      updateParams.push(vendorData.city);
    }
    if (vendorData.gst_number !== undefined) {
      updateFields.push('gst_number = ?');
      updateParams.push(vendorData.gst_number);
    }
    if (vendorData.pan_number !== undefined) {
      updateFields.push('pan_number = ?');
      updateParams.push(vendorData.pan_number);
    }
    if (vendorData.status !== undefined) {
      updateFields.push('status = ?');
      updateParams.push(vendorData.status);
    }
    if (vendorData.bank_name !== undefined) {
      updateFields.push('bank_name = ?');
      updateParams.push(vendorData.bank_name);
    }
    if (vendorData.account_holder_name !== undefined) {
      updateFields.push('account_holder_name = ?');
      updateParams.push(vendorData.account_holder_name);
    }
    if (vendorData.account_number !== undefined) {
      updateFields.push('account_number = ?');
      updateParams.push(vendorData.account_number ? parseInt(vendorData.account_number) : null);
    }
    if (vendorData.ifsc_code !== undefined) {
      updateFields.push('ifsc_code = ?');
      updateParams.push(vendorData.ifsc_code);
    }
    if (vendorData.account_type !== undefined) {
      updateFields.push('account_type = ?');
      updateParams.push(vendorData.account_type);
    }
    if (vendorData.upi_id !== undefined) {
      updateFields.push('upi_id = ?');
      updateParams.push(vendorData.upi_id);
    }
    if (vendorData.address !== undefined) {
      updateFields.push('address = ?');
      updateParams.push(vendorData.address);
    }
    
    if (updateFields.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No fields to update' })
      };
    }
    
    updateParams.push(identifier);
    
    const updateQuery = `UPDATE vendors SET ${updateFields.join(', ')} WHERE ${identifierField} = ?`;
    
    await connection.execute(updateQuery, updateParams);
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Vendor updated successfully' })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating vendor:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete vendor(s) */
const deleteVendor = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting vendor with data:', deleteData);
    
    // Accept array of ids or insti_ids, or single id/insti_id
    let identifiers = [];
    let identifierField = 'id';
    
    if (Array.isArray(deleteData.ids)) {
      identifiers = deleteData.ids;
      identifierField = 'id';
    } else if (Array.isArray(deleteData.insti_ids)) {
      identifiers = deleteData.insti_ids;
      identifierField = 'insti_id';
    } else if (deleteData.id) {
      identifiers = [deleteData.id];
      identifierField = 'id';
    } else if (deleteData.insti_id) {
      identifiers = [deleteData.insti_id];
      identifierField = 'insti_id';
    } else {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'Provide id(s) or insti_id(s) to delete. Format: {ids: [1,2,3]} or {insti_ids: ["INST123"]} or {id: 1} or {insti_id: "INST123"}' 
        })
      };
    }
    
    if (identifiers.length === 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No identifiers provided for deletion' })
      };
    }
    
    connection = await pool.getConnection();
    
    const deleteQuery = `DELETE FROM vendors WHERE ${identifierField} IN (?)`;
    const [result] = await connection.query(deleteQuery, [identifiers]);
    
    connection.release();
    
    if (result.affectedRows === 0) {
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No vendors found to delete' })
      };
    }
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ 
        message: 'Vendor(s) deleted successfully',
        deletedCount: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) connection.release();
    console.error('Error deleting vendor:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

