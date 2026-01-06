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
        return await getBulkOrder(queryStringParameters);
      case 'POST':
        return await createBulkOrder(parsedBody || body);
      case 'PUT':
        return await updateBulkOrder(parsedBody || body);
      case 'DELETE':
        return await deleteBulkOrder(parsedBody || body);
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

/** GET - Fetch bulkOrder records (filtered by id, insti_id, schoolName, Name, phone, added_by) */
const getBulkOrder = async (queryStringParameters) => {
  console.log('getBulkOrder called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const schoolName = params.schoolName ? cleanParam(params.schoolName) : null;
    const Name = params.Name ? cleanParam(params.Name) : null;
    const phone = params.phone ? cleanParam(params.phone) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, schoolName, Name, phone, address, item_id, item_name, total, payment, notes, added_by, created_at FROM bulkOrder WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (schoolName) {
      query += ' AND schoolName LIKE ?';
      queryParams.push(`%${schoolName}%`);
    }
    
    if (Name) {
      query += ' AND Name LIKE ?';
      queryParams.push(`%${Name}%`);
    }
    
    if (phone) {
      query += ' AND phone = ?';
      queryParams.push(BigInt(phone));
    }
    
    if (added_by) {
      query += ' AND added_by = ?';
      queryParams.push(added_by);
    }
    
    // If no filters provided, fetch all records
    if (queryParams.length === 0) {
      query = 'SELECT id, insti_id, schoolName, Name, phone, address, item_id, item_name, total, payment, notes, added_by, created_at FROM bulkOrder';
    }
    
    query += ' ORDER BY created_at DESC';
    
    console.log('Executing query:', query);
    console.log('With params:', JSON.stringify(queryParams));
    
    const [results] = await connection.execute(query, queryParams);
    
    console.log('Query returned', results.length, 'results');
    
    // Convert JSON columns back to strings for proper frontend handling
    const processedResults = results.map(row => ({
      ...row,
      item_id: typeof row.item_id === 'object' ? JSON.stringify(row.item_id) : row.item_id,
      item_name: typeof row.item_name === 'object' ? JSON.stringify(row.item_name) : row.item_name,
    }));
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(processedResults)
    };
  } catch (error) {
    console.error('Error in getBulkOrder:', error);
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

/** POST - Create bulkOrder record */
const createBulkOrder = async (body) => {
  let connection;
  try {
    const orderData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating bulkOrder with data:', orderData);
    
    // Required fields validation
    const requiredFields = ['schoolName', 'Name', 'phone', 'address', 'item_id', 'item_name', 'total', 'payment', 'added_by'];
    const missingFields = requiredFields.filter(field => !orderData[field] && orderData[field] !== 0);
    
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
    
    // Validate total is numeric and positive
    if (isNaN(orderData.total) || parseFloat(orderData.total) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'total must be a positive number' })
      };
    }
    
    // Validate phone is numeric
    if (isNaN(orderData.phone)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'phone must be a valid number' })
      };
    }
    
    // Validate item_id and item_name are valid JSON
    let itemIdJson, itemNameJson;
    try {
      itemIdJson = typeof orderData.item_id === 'string' ? JSON.parse(orderData.item_id) : orderData.item_id;
      itemNameJson = typeof orderData.item_name === 'string' ? JSON.parse(orderData.item_name) : orderData.item_name;
    } catch (jsonError) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'item_id and item_name must be valid JSON' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from orderData (optional)
    let insti_id = orderData.insti_id && orderData.insti_id.trim() 
      ? orderData.insti_id.trim() 
      : null;
    
    // Insert bulkOrder
    const insertQuery = `
      INSERT INTO bulkOrder 
      (insti_id, schoolName, Name, phone, address, item_id, item_name, total, payment, notes, added_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const insertParams = [
      insti_id,
      orderData.schoolName,
      orderData.Name,
      BigInt(orderData.phone),
      orderData.address,
      JSON.stringify(itemIdJson),
      JSON.stringify(itemNameJson),
      BigInt(orderData.total),
      orderData.payment,
      orderData.notes || null,
      orderData.added_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Bulk order created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        total: orderData.total
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating bulkOrder:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update bulkOrder record */
const updateBulkOrder = async (body) => {
  let connection;
  try {
    const orderData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating bulkOrder with data:', orderData);
    
    // Must have id or insti_id to identify the record
    if (!orderData.insti_id && !orderData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update bulkOrder record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if record exists
    const identifier = orderData.insti_id || orderData.id;
    const identifierField = orderData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM bulkOrder WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Bulk order record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (orderData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(orderData.insti_id);
    }
    if (orderData.schoolName !== undefined) {
      updateFields.push('schoolName = ?');
      updateParams.push(orderData.schoolName);
    }
    if (orderData.Name !== undefined) {
      updateFields.push('Name = ?');
      updateParams.push(orderData.Name);
    }
    if (orderData.phone !== undefined) {
      if (orderData.phone !== null && isNaN(orderData.phone)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'phone must be a valid number' })
        };
      }
      updateFields.push('phone = ?');
      updateParams.push(orderData.phone ? BigInt(orderData.phone) : null);
    }
    if (orderData.address !== undefined) {
      updateFields.push('address = ?');
      updateParams.push(orderData.address);
    }
    if (orderData.item_id !== undefined) {
      try {
        const itemIdJson = typeof orderData.item_id === 'string' ? JSON.parse(orderData.item_id) : orderData.item_id;
        updateFields.push('item_id = ?');
        updateParams.push(JSON.stringify(itemIdJson));
      } catch (jsonError) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'item_id must be valid JSON' })
        };
      }
    }
    if (orderData.item_name !== undefined) {
      try {
        const itemNameJson = typeof orderData.item_name === 'string' ? JSON.parse(orderData.item_name) : orderData.item_name;
        updateFields.push('item_name = ?');
        updateParams.push(JSON.stringify(itemNameJson));
      } catch (jsonError) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'item_name must be valid JSON' })
        };
      }
    }
    if (orderData.total !== undefined) {
      if (isNaN(orderData.total) || parseFloat(orderData.total) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'total must be a positive number' })
        };
      }
      updateFields.push('total = ?');
      updateParams.push(BigInt(orderData.total));
    }
    if (orderData.payment !== undefined) {
      updateFields.push('payment = ?');
      updateParams.push(orderData.payment);
    }
    if (orderData.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push(orderData.notes || null);
    }
    if (orderData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(orderData.added_by);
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
      UPDATE bulkOrder 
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
        message: 'Bulk order record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating bulkOrder:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete bulkOrder record(s) */
const deleteBulkOrder = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting bulkOrder with data:', deleteData);
    
    // Must have id, ids, insti_id, or insti_ids to identify the record(s)
    const id = deleteData.id;
    const ids = deleteData.ids; // Array of IDs
    const insti_id = deleteData.insti_id;
    const insti_ids = deleteData.insti_ids; // Array of insti_ids
    
    if (!id && !ids && !insti_id && !insti_ids) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'id, ids, insti_id, or insti_ids is required to delete bulkOrder record(s)' 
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
      deleteQuery = `DELETE FROM bulkOrder WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM bulkOrder WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM bulkOrder WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM bulkOrder WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No bulkOrder record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Bulk order record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting bulkOrder:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

