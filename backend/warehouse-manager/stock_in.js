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
        return await getStockIn(queryStringParameters);
      case 'POST':
        return await createStockIn(parsedBody || body);
      case 'PUT':
        return await updateStockIn(parsedBody || body);
      case 'DELETE':
        return await deleteStockIn(parsedBody || body);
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

/** GET - Fetch stock_in records (filtered by id, insti_id, purchase_order, or added_by) */
const getStockIn = async (queryStringParameters) => {
  console.log('getStockIn called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const purchase_order = params.purchase_order ? cleanParam(params.purchase_order) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, entry_mode, purchase_order, receiving_quantity, notes, added_by, created_at FROM stock_in WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (purchase_order) {
      query += ' AND purchase_order LIKE ?';
      queryParams.push(`%${purchase_order}%`);
    }
    
    if (added_by) {
      query += ' AND added_by LIKE ?';
      queryParams.push(`%${added_by}%`);
    }
    
    // If no filters provided, fetch all stock_in records (allow empty filter for listing all)
    if (queryParams.length === 0) {
      // Remove the WHERE 1=1 condition and fetch all
      query = 'SELECT id, insti_id, entry_mode, purchase_order, receiving_quantity, notes, added_by, created_at FROM stock_in';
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
    console.error('Error in getStockIn:', error);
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

/** POST - Create stock_in record */
const createStockIn = async (body) => {
  let connection;
  try {
    const stockInData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating stock_in with data:', stockInData);
    
    // Required fields validation
    const requiredFields = ['entry_mode', 'purchase_order', 'receiving_quantity', 'added_by'];
    const missingFields = requiredFields.filter(field => !stockInData[field]);
    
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
    
    // Validate receiving_quantity is numeric and positive
    if (isNaN(stockInData.receiving_quantity) || parseFloat(stockInData.receiving_quantity) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'receiving_quantity must be a positive number' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from stockInData (optional)
    let insti_id = stockInData.insti_id && stockInData.insti_id.trim() 
      ? stockInData.insti_id.trim() 
      : null;
    
    // Insert stock_in
    const insertQuery = `
      INSERT INTO stock_in 
      (insti_id, entry_mode, purchase_order, receiving_quantity, notes, added_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    
    const insertParams = [
      insti_id,
      stockInData.entry_mode,
      stockInData.purchase_order,
      parseInt(stockInData.receiving_quantity),
      stockInData.notes || null,
      stockInData.added_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Stock in record created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        entry_mode: stockInData.entry_mode,
        purchase_order: stockInData.purchase_order,
        receiving_quantity: stockInData.receiving_quantity
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating stock_in:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update stock_in record */
const updateStockIn = async (body) => {
  let connection;
  try {
    const stockInData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating stock_in with data:', stockInData);
    
    // Must have id or insti_id to identify the stock_in record
    if (!stockInData.insti_id && !stockInData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update stock_in record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if stock_in record exists
    const identifier = stockInData.insti_id || stockInData.id;
    const identifierField = stockInData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM stock_in WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Stock in record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (stockInData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(stockInData.insti_id);
    }
    if (stockInData.entry_mode !== undefined) {
      updateFields.push('entry_mode = ?');
      updateParams.push(stockInData.entry_mode);
    }
    if (stockInData.purchase_order !== undefined) {
      updateFields.push('purchase_order = ?');
      updateParams.push(stockInData.purchase_order);
    }
    if (stockInData.receiving_quantity !== undefined) {
      if (isNaN(stockInData.receiving_quantity) || parseFloat(stockInData.receiving_quantity) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'receiving_quantity must be a positive number' })
        };
      }
      updateFields.push('receiving_quantity = ?');
      updateParams.push(parseInt(stockInData.receiving_quantity));
    }
    if (stockInData.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push(stockInData.notes || null);
    }
    if (stockInData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(stockInData.added_by);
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
      UPDATE stock_in 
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
        message: 'Stock in record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating stock_in:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete stock_in record(s) */
const deleteStockIn = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting stock_in with data:', deleteData);
    
    // Must have id, ids, insti_id, or insti_ids to identify the stock_in record(s)
    const id = deleteData.id;
    const ids = deleteData.ids; // Array of IDs
    const insti_id = deleteData.insti_id;
    const insti_ids = deleteData.insti_ids; // Array of insti_ids
    
    if (!id && !ids && !insti_id && !insti_ids) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'id, ids, insti_id, or insti_ids is required to delete stock_in record(s)' 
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
      deleteQuery = `DELETE FROM stock_in WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM stock_in WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM stock_in WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM stock_in WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No stock_in record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Stock in record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting stock_in:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

