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
        return await getUniformSetBulk(queryStringParameters);
      case 'POST':
        return await createUniformSetBulk(parsedBody || body);
      case 'PUT':
        return await updateUniformSetBulk(parsedBody || body);
      case 'DELETE':
        return await deleteUniformSetBulk(parsedBody || body);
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

/** GET - Fetch uniform_set_bulk records (filtered by id, insti_id, setName, schoolName, added_by) */
const getUniformSetBulk = async (queryStringParameters) => {
  console.log('getUniformSetBulk called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const setName = params.setName ? cleanParam(params.setName) : null;
    const schoolName = params.schoolName ? cleanParam(params.schoolName) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, setName, description, schoolName, item_id, item_name, size, color, quantity, totalAmount, added_by, created_at FROM uniform_set_bulk WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (setName) {
      query += ' AND setName LIKE ?';
      queryParams.push(`%${setName}%`);
    }
    
    if (schoolName) {
      query += ' AND schoolName LIKE ?';
      queryParams.push(`%${schoolName}%`);
    }
    
    if (added_by) {
      query += ' AND added_by = ?';
      queryParams.push(added_by);
    }
    
    // If no filters provided, fetch all records
    if (queryParams.length === 0) {
      query = 'SELECT id, insti_id, setName, description, schoolName, item_id, item_name, size, color, quantity, totalAmount, added_by, created_at FROM uniform_set_bulk';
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
    console.error('Error in getUniformSetBulk:', error);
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

/** POST - Create uniform_set_bulk record */
const createUniformSetBulk = async (body) => {
  let connection;
  try {
    const uniformData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating uniform_set_bulk with data:', uniformData);
    
    // Required fields validation
    const requiredFields = ['setName', 'schoolName', 'item_id', 'item_name', 'totalAmount', 'added_by'];
    const missingFields = requiredFields.filter(field => !uniformData[field] && uniformData[field] !== 0);
    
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
    
    // Validate totalAmount is numeric and positive
    if (isNaN(uniformData.totalAmount) || parseFloat(uniformData.totalAmount) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'totalAmount must be a positive number' })
      };
    }
    
    // Validate item_id and item_name are valid JSON
    let itemIdJson, itemNameJson;
    try {
      itemIdJson = typeof uniformData.item_id === 'string' ? JSON.parse(uniformData.item_id) : uniformData.item_id;
      itemNameJson = typeof uniformData.item_name === 'string' ? JSON.parse(uniformData.item_name) : uniformData.item_name;
    } catch (jsonError) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'item_id and item_name must be valid JSON' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from uniformData (optional)
    let insti_id = uniformData.insti_id && uniformData.insti_id.trim() 
      ? uniformData.insti_id.trim() 
      : null;
    
    // Insert uniform_set_bulk
    const insertQuery = `
      INSERT INTO uniform_set_bulk 
      (insti_id, setName, description, schoolName, item_id, item_name, size, color, quantity, totalAmount, added_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const insertParams = [
      insti_id,
      uniformData.setName,
      uniformData.description || null,
      uniformData.schoolName,
      JSON.stringify(itemIdJson),
      JSON.stringify(itemNameJson),
      uniformData.size || null,  // size is varchar, not bigint
      uniformData.color || null,
      uniformData.quantity ? BigInt(Math.round(parseFloat(uniformData.quantity))) : null,
      BigInt(Math.round(parseFloat(uniformData.totalAmount))),
      uniformData.added_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Uniform set bulk created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        totalAmount: uniformData.totalAmount
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating uniform_set_bulk:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update uniform_set_bulk record */
const updateUniformSetBulk = async (body) => {
  let connection;
  try {
    const uniformData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating uniform_set_bulk with data:', uniformData);
    
    // Must have id or insti_id to identify the record
    if (!uniformData.insti_id && !uniformData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update uniform_set_bulk record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if record exists
    const identifier = uniformData.insti_id || uniformData.id;
    const identifierField = uniformData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM uniform_set_bulk WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Uniform set bulk record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (uniformData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(uniformData.insti_id);
    }
    if (uniformData.setName !== undefined) {
      updateFields.push('setName = ?');
      updateParams.push(uniformData.setName);
    }
    if (uniformData.description !== undefined) {
      updateFields.push('description = ?');
      updateParams.push(uniformData.description || null);
    }
    if (uniformData.schoolName !== undefined) {
      updateFields.push('schoolName = ?');
      updateParams.push(uniformData.schoolName);
    }
    if (uniformData.item_id !== undefined) {
      try {
        const itemIdJson = typeof uniformData.item_id === 'string' ? JSON.parse(uniformData.item_id) : uniformData.item_id;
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
    if (uniformData.item_name !== undefined) {
      try {
        const itemNameJson = typeof uniformData.item_name === 'string' ? JSON.parse(uniformData.item_name) : uniformData.item_name;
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
    if (uniformData.size !== undefined) {
      updateFields.push('size = ?');
      updateParams.push(uniformData.size || null);  // size is varchar, not bigint
    }
    if (uniformData.color !== undefined) {
      updateFields.push('color = ?');
      updateParams.push(uniformData.color || null);
    }
    if (uniformData.quantity !== undefined) {
      updateFields.push('quantity = ?');
      updateParams.push(uniformData.quantity ? BigInt(Math.round(parseFloat(uniformData.quantity))) : null);
    }
    if (uniformData.totalAmount !== undefined) {
      const totalAmountValue = parseFloat(uniformData.totalAmount);
      if (isNaN(totalAmountValue) || totalAmountValue < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'totalAmount must be a positive number' })
        };
      }
      updateFields.push('totalAmount = ?');
      updateParams.push(BigInt(Math.round(totalAmountValue)));
    }
    if (uniformData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(uniformData.added_by);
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
      UPDATE uniform_set_bulk 
      SET ${updateFields.join(', ')}
      WHERE ${identifierField} = ?
    `;
    
    console.log('Executing update query:', updateQuery);
    console.log('With params:', updateParams.map(p => typeof p === 'bigint' ? p.toString() : p));
    
    await connection.execute(updateQuery, updateParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Uniform set bulk record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
        connection.release();
      } catch (rollbackError) {
        console.error('Error rolling back transaction:', rollbackError);
      }
    }
    console.error('Error updating uniform_set_bulk:', error);
    console.error('Error details:', {
      message: error.message,
      code: error.code,
      sqlMessage: error.sqlMessage,
      stack: error.stack
    });
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ 
        message: 'Internal Server Error', 
        error: error.message,
        sqlMessage: error.sqlMessage || '',
        code: error.code || ''
      })
    };
  }
};

/** DELETE - Delete uniform_set_bulk record(s) */
const deleteUniformSetBulk = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting uniform_set_bulk with data:', deleteData);
    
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
          message: 'id, ids, insti_id, or insti_ids is required to delete uniform_set_bulk record(s)' 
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
      deleteQuery = `DELETE FROM uniform_set_bulk WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM uniform_set_bulk WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM uniform_set_bulk WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM uniform_set_bulk WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No uniform_set_bulk record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Uniform set bulk record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting uniform_set_bulk:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

