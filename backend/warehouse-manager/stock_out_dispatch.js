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
        return await getStockOutDispatch(queryStringParameters);
      case 'POST':
        return await createStockOutDispatch(parsedBody || body);
      case 'PUT':
        return await updateStockOutDispatch(parsedBody || body);
      case 'DELETE':
        return await deleteStockOutDispatch(parsedBody || body);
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

/** GET - Fetch stockout_dispatch records (filtered by id, insti_id, branch_id, branch_name, or dispatch_number) */
const getStockOutDispatch = async (queryStringParameters) => {
  console.log('getStockOutDispatch called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const branch_id = params.branch_id ? cleanParam(params.branch_id) : null;
    const branch_name = params.branch_name ? cleanParam(params.branch_name) : null;
    const dispatch_number = params.dispatch_number ? cleanParam(params.dispatch_number) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, branch_id, branch_name, dispatch_number, product, quatity, notes, added_by, created_at FROM stockout_dispatch WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (branch_id) {
      query += ' AND branch_id = ?';
      queryParams.push(branch_id);
    }
    
    if (branch_name) {
      query += ' AND branch_name LIKE ?';
      queryParams.push(`%${branch_name}%`);
    }
    
    if (dispatch_number) {
      query += ' AND dispatch_number = ?';
      queryParams.push(parseInt(dispatch_number));
    }
    
    // If no filters provided, fetch all stockout_dispatch records (allow empty filter for listing all)
    if (queryParams.length === 0) {
      // Remove the WHERE 1=1 condition and fetch all
      query = 'SELECT id, insti_id, branch_id, branch_name, dispatch_number, product, quatity, notes, added_by, created_at FROM stockout_dispatch';
    }
    
    query += ' ORDER BY created_at DESC';
    
    console.log('Executing query:', query);
    console.log('With params:', JSON.stringify(queryParams));
    
    const [results] = await connection.execute(query, queryParams);
    
    // Parse JSON fields (product, quatity) from string to object
    const parsedResults = results.map(row => ({
      ...row,
      product: row.product ? (typeof row.product === 'string' ? JSON.parse(row.product) : row.product) : null,
      quatity: row.quatity ? (typeof row.quatity === 'string' ? JSON.parse(row.quatity) : row.quatity) : null
    }));
    
    console.log('Query returned', parsedResults.length, 'results');
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(parsedResults)
    };
  } catch (error) {
    console.error('Error in getStockOutDispatch:', error);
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

/** POST - Create stockout_dispatch record */
const createStockOutDispatch = async (body) => {
  let connection;
  try {
    const dispatchData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating stockout_dispatch with data:', dispatchData);
    
    // Required fields validation
    const requiredFields = ['branch_id', 'branch_name', 'dispatch_number', 'product', 'quatity', 'added_by'];
    const missingFields = requiredFields.filter(field => {
      if (field === 'product' || field === 'quatity') {
        // For JSON fields, check if they exist and are valid arrays
        return !dispatchData[field] || (Array.isArray(dispatchData[field]) && dispatchData[field].length === 0);
      }
      return !dispatchData[field];
    });
    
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
    
    // Validate JSON fields are arrays
    if (!Array.isArray(dispatchData.product)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'product must be an array' })
      };
    }
    
    if (!Array.isArray(dispatchData.quatity)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'quatity must be an array' })
      };
    }
    
    // Validate arrays have same length
    if (dispatchData.product.length !== dispatchData.quatity.length) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'product and quatity arrays must have the same length' })
      };
    }
    
    // Validate all quantities are positive numbers
    const invalidQuantities = dispatchData.quatity.filter(qty => isNaN(qty) || parseFloat(qty) < 0);
    if (invalidQuantities.length > 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'All quantities must be positive numbers' })
      };
    }
    
    // Validate dispatch_number is a positive number
    if (isNaN(dispatchData.dispatch_number) || parseFloat(dispatchData.dispatch_number) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'dispatch_number must be a positive number' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from dispatchData (optional)
    let insti_id = dispatchData.insti_id && dispatchData.insti_id.trim() 
      ? dispatchData.insti_id.trim() 
      : null;
    
    // Insert stockout_dispatch
    const insertQuery = `
      INSERT INTO stockout_dispatch 
      (insti_id, branch_id, branch_name, dispatch_number, product, quatity, notes, added_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const insertParams = [
      insti_id,
      dispatchData.branch_id,
      dispatchData.branch_name,
      parseInt(dispatchData.dispatch_number),
      JSON.stringify(dispatchData.product), // Stringify JSON array
      JSON.stringify(dispatchData.quatity), // Stringify JSON array
      dispatchData.notes || null,
      dispatchData.added_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Stock out dispatch record created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        branch_id: dispatchData.branch_id,
        branch_name: dispatchData.branch_name,
        dispatch_number: dispatchData.dispatch_number,
        product: dispatchData.product,
        quatity: dispatchData.quatity
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating stockout_dispatch:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update stockout_dispatch record */
const updateStockOutDispatch = async (body) => {
  let connection;
  try {
    const dispatchData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating stockout_dispatch with data:', dispatchData);
    
    // Must have id or insti_id to identify the stockout_dispatch record
    if (!dispatchData.insti_id && !dispatchData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update stockout_dispatch record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if stockout_dispatch record exists
    const identifier = dispatchData.insti_id || dispatchData.id;
    const identifierField = dispatchData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM stockout_dispatch WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Stock out dispatch record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (dispatchData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(dispatchData.insti_id);
    }
    if (dispatchData.branch_id !== undefined) {
      updateFields.push('branch_id = ?');
      updateParams.push(dispatchData.branch_id);
    }
    if (dispatchData.branch_name !== undefined) {
      updateFields.push('branch_name = ?');
      updateParams.push(dispatchData.branch_name);
    }
    if (dispatchData.dispatch_number !== undefined) {
      if (isNaN(dispatchData.dispatch_number) || parseFloat(dispatchData.dispatch_number) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'dispatch_number must be a positive number' })
        };
      }
      updateFields.push('dispatch_number = ?');
      updateParams.push(parseInt(dispatchData.dispatch_number));
    }
    if (dispatchData.product !== undefined) {
      if (!Array.isArray(dispatchData.product)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'product must be an array' })
        };
      }
      updateFields.push('product = ?');
      updateParams.push(JSON.stringify(dispatchData.product));
    }
    if (dispatchData.quatity !== undefined) {
      if (!Array.isArray(dispatchData.quatity)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'quatity must be an array' })
        };
      }
      // Validate all quantities are positive numbers
      const invalidQuantities = dispatchData.quatity.filter(qty => isNaN(qty) || parseFloat(qty) < 0);
      if (invalidQuantities.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'All quantities must be positive numbers' })
        };
      }
      updateFields.push('quatity = ?');
      updateParams.push(JSON.stringify(dispatchData.quatity));
    }
    if (dispatchData.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push(dispatchData.notes || null);
    }
    if (dispatchData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(dispatchData.added_by);
    }
    
    // Validate product and quatity arrays have same length if both are being updated
    if (dispatchData.product !== undefined && dispatchData.quatity !== undefined) {
      if (dispatchData.product.length !== dispatchData.quatity.length) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'product and quatity arrays must have the same length' })
        };
      }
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
      UPDATE stockout_dispatch 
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
        message: 'Stock out dispatch record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating stockout_dispatch:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete stockout_dispatch record(s) */
const deleteStockOutDispatch = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting stockout_dispatch with data:', deleteData);
    
    // Must have id, ids, insti_id, or insti_ids to identify the stockout_dispatch record(s)
    const id = deleteData.id;
    const ids = deleteData.ids; // Array of IDs
    const insti_id = deleteData.insti_id;
    const insti_ids = deleteData.insti_ids; // Array of insti_ids
    
    if (!id && !ids && !insti_id && !insti_ids) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'id, ids, insti_id, or insti_ids is required to delete stockout_dispatch record(s)' 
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
      deleteQuery = `DELETE FROM stockout_dispatch WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM stockout_dispatch WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM stockout_dispatch WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM stockout_dispatch WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No stockout_dispatch record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Stock out dispatch record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting stockout_dispatch:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

