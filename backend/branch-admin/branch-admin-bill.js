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
        return await getBranchAdminBill(queryStringParameters);
      case 'POST':
        return await createBranchAdminBill(parsedBody || body);
      case 'PUT':
        return await updateBranchAdminBill(parsedBody || body);
      case 'DELETE':
        return await deleteBranchAdminBill(parsedBody || body);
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

/** GET - Fetch branch_admin_bill records (filtered by id, insti_id, name, phone, email, student_id, school_name, class, section, added_by) */
const getBranchAdminBill = async (queryStringParameters) => {
  console.log('getBranchAdminBill called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const name = params.name ? cleanParam(params.name) : null;
    const phone = params.phone ? cleanParam(params.phone) : null;
    const email = params.email ? cleanParam(params.email) : null;
    const student_id = params.student_id ? cleanParam(params.student_id) : null;
    const school_name = params.school_name ? cleanParam(params.school_name) : null;
    const class_name = params.class ? cleanParam(params.class) : null;
    const section = params.section ? cleanParam(params.section) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, name, phone, email, address, student_id, school_name, `class`, section, product_code, bill_discount, total_amount, paid_amount, payment_method, amount_pad, notes, added_by, created_at FROM branch_admin_bill WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (name) {
      query += ' AND name LIKE ?';
      queryParams.push(`%${name}%`);
    }
    
    if (phone) {
      query += ' AND phone = ?';
      queryParams.push(BigInt(phone));
    }
    
    if (email) {
      query += ' AND email LIKE ?';
      queryParams.push(`%${email}%`);
    }
    
    if (student_id) {
      query += ' AND student_id = ?';
      queryParams.push(student_id);
    }
    
    if (school_name) {
      query += ' AND school_name LIKE ?';
      queryParams.push(`%${school_name}%`);
    }
    
    if (class_name) {
      query += ' AND `class` = ?';
      queryParams.push(class_name);
    }
    
    if (section) {
      query += ' AND section = ?';
      queryParams.push(section);
    }
    
    if (added_by) {
      query += ' AND added_by = ?';
      queryParams.push(added_by);
    }
    
    // If no filters provided, fetch all bills
    if (queryParams.length === 0) {
      query = 'SELECT id, insti_id, name, phone, email, address, student_id, school_name, `class`, section, product_code, bill_discount, total_amount, paid_amount, payment_method, amount_pad, notes, added_by, created_at FROM branch_admin_bill';
    }
    
    query += ' ORDER BY created_at DESC';
    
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
    console.error('Error in getBranchAdminBill:', error);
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

/** POST - Create branch_admin_bill record */
const createBranchAdminBill = async (body) => {
  let connection;
  try {
    const billData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating branch_admin_bill with data:', billData);
    
    // Required fields validation
    const requiredFields = ['name', 'total_amount', 'paid_amount', 'payment_method', 'added_by'];
    const missingFields = requiredFields.filter(field => !billData[field] && billData[field] !== 0);
    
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
    
    // Validate numeric fields
    if (isNaN(billData.total_amount) || parseFloat(billData.total_amount) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'total_amount must be a positive number' })
      };
    }
    
    if (isNaN(billData.paid_amount) || parseFloat(billData.paid_amount) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'paid_amount must be a positive number' })
      };
    }
    
    if (billData.bill_discount !== undefined && billData.bill_discount !== null) {
      if (isNaN(billData.bill_discount) || parseFloat(billData.bill_discount) < 0) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'bill_discount must be a positive number' })
        };
      }
    }
    
    if (billData.amount_pad !== undefined && billData.amount_pad !== null) {
      if (isNaN(billData.amount_pad) || parseFloat(billData.amount_pad) < 0) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'amount_pad must be a positive number' })
        };
      }
    }
    
    if (billData.phone !== undefined && billData.phone !== null) {
      if (isNaN(billData.phone)) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'phone must be a valid number' })
        };
      }
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from billData (optional)
    let insti_id = billData.insti_id && billData.insti_id.trim() 
      ? billData.insti_id.trim() 
      : null;
    
    // Insert branch_admin_bill
    const insertQuery = `
      INSERT INTO branch_admin_bill 
      (insti_id, name, phone, email, address, student_id, school_name, \`class\`, section, product_code, bill_discount, total_amount, paid_amount, payment_method, amount_pad, notes, added_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    // Handle product_code - store as JSON array if provided, otherwise null
    let productCodeJson = null;
    if (billData.product_code) {
      try {
        // If it's already a string (JSON), use it; otherwise stringify
        productCodeJson = typeof billData.product_code === 'string' 
          ? billData.product_code 
          : JSON.stringify(billData.product_code);
      } catch (e) {
        // If not valid JSON, store as string
        productCodeJson = String(billData.product_code);
      }
    }
    
    const insertParams = [
      insti_id,
      billData.name || null,
      billData.phone ? BigInt(billData.phone) : null,
      billData.email || null,
      billData.address || null,
      billData.student_id || null,
      billData.school_name || null,
      billData.class || null,
      billData.section || null,
      productCodeJson,
      (billData.bill_discount !== undefined && billData.bill_discount !== null && billData.bill_discount > 0) ? BigInt(billData.bill_discount) : null,
      BigInt(billData.total_amount),
      BigInt(billData.paid_amount),
      billData.payment_method,
      billData.amount_pad ? BigInt(billData.amount_pad) : null,
      billData.notes || null,
      billData.added_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Branch admin bill created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        total_amount: billData.total_amount
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating branch_admin_bill:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update branch_admin_bill record */
const updateBranchAdminBill = async (body) => {
  let connection;
  try {
    const billData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating branch_admin_bill with data:', billData);
    
    // Must have id or insti_id to identify the bill record
    if (!billData.insti_id && !billData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update branch_admin_bill record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if bill record exists
    const identifier = billData.insti_id || billData.id;
    const identifierField = billData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM branch_admin_bill WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Branch admin bill record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (billData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(billData.insti_id);
    }
    if (billData.name !== undefined) {
      updateFields.push('name = ?');
      updateParams.push(billData.name);
    }
    if (billData.phone !== undefined) {
      if (billData.phone !== null && isNaN(billData.phone)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'phone must be a valid number' })
        };
      }
      updateFields.push('phone = ?');
      updateParams.push(billData.phone ? BigInt(billData.phone) : null);
    }
    if (billData.email !== undefined) {
      updateFields.push('email = ?');
      updateParams.push(billData.email || null);
    }
    if (billData.address !== undefined) {
      updateFields.push('address = ?');
      updateParams.push(billData.address || null);
    }
    if (billData.student_id !== undefined) {
      updateFields.push('student_id = ?');
      updateParams.push(billData.student_id || null);
    }
    if (billData.school_name !== undefined) {
      updateFields.push('school_name = ?');
      updateParams.push(billData.school_name || null);
    }
    if (billData.class !== undefined) {
      updateFields.push('`class` = ?');
      updateParams.push(billData.class || null);
    }
    if (billData.section !== undefined) {
      updateFields.push('section = ?');
      updateParams.push(billData.section || null);
    }
    if (billData.product_code !== undefined) {
      // Handle product_code - store as JSON string if array, otherwise as string
      let productCodeJson = null;
      if (billData.product_code) {
        try {
          productCodeJson = typeof billData.product_code === 'string' 
            ? billData.product_code 
            : JSON.stringify(billData.product_code);
        } catch (e) {
          productCodeJson = String(billData.product_code);
        }
      }
      updateFields.push('product_code = ?');
      updateParams.push(productCodeJson);
    }
    if (billData.bill_discount !== undefined) {
      if (billData.bill_discount !== null && (isNaN(billData.bill_discount) || parseFloat(billData.bill_discount) < 0)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'bill_discount must be a positive number' })
        };
      }
      updateFields.push('bill_discount = ?');
      updateParams.push(billData.bill_discount ? BigInt(billData.bill_discount) : null);
    }
    if (billData.total_amount !== undefined) {
      if (isNaN(billData.total_amount) || parseFloat(billData.total_amount) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'total_amount must be a positive number' })
        };
      }
      updateFields.push('total_amount = ?');
      updateParams.push(BigInt(billData.total_amount));
    }
    if (billData.paid_amount !== undefined) {
      if (isNaN(billData.paid_amount) || parseFloat(billData.paid_amount) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'paid_amount must be a positive number' })
        };
      }
      updateFields.push('paid_amount = ?');
      updateParams.push(BigInt(billData.paid_amount));
    }
    if (billData.payment_method !== undefined) {
      updateFields.push('payment_method = ?');
      updateParams.push(billData.payment_method);
    }
    if (billData.amount_pad !== undefined) {
      if (billData.amount_pad !== null && (isNaN(billData.amount_pad) || parseFloat(billData.amount_pad) < 0)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'amount_pad must be a positive number' })
        };
      }
      updateFields.push('amount_pad = ?');
      updateParams.push(billData.amount_pad ? BigInt(billData.amount_pad) : null);
    }
    if (billData.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push(billData.notes || null);
    }
    if (billData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(billData.added_by);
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
    
    // Add identifier to params
    updateParams.push(identifier);
    
    const updateQuery = `
      UPDATE branch_admin_bill 
      SET ${updateFields.join(', ')}
      WHERE ${identifierField} = ?
    `;
    
    console.log('Executing update query:', updateQuery);
    console.log('With params:', JSON.stringify(updateParams));
    
    await connection.execute(updateQuery, updateParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Branch admin bill record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating branch_admin_bill:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete branch_admin_bill record(s) */
const deleteBranchAdminBill = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting branch_admin_bill with data:', deleteData);
    
    // Must have id, ids, insti_id, or insti_ids to identify the bill record(s)
    const id = deleteData.id;
    const ids = deleteData.ids; // Array of IDs
    const insti_id = deleteData.insti_id;
    const insti_ids = deleteData.insti_ids; // Array of insti_ids
    
    if (!id && !ids && !insti_id && !insti_ids) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'id, ids, insti_id, or insti_ids is required to delete branch_admin_bill record(s)' 
        })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    let deleteQuery;
    let deleteParams = [];
    
    if (ids && Array.isArray(ids) && ids.length > 0) {
      // Delete multiple by IDs
      const placeholders = ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM branch_admin_bill WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM branch_admin_bill WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM branch_admin_bill WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM branch_admin_bill WHERE insti_id = ?';
      deleteParams = [insti_id];
    } else {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid delete parameters' })
      };
    }
    
    console.log('Executing delete query:', deleteQuery);
    console.log('With params:', JSON.stringify(deleteParams));
    
    const [result] = await connection.execute(deleteQuery, deleteParams);
    
    if (result.affectedRows === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No branch_admin_bill record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Branch admin bill record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting branch_admin_bill:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

