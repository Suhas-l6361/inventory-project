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
        return await getBookSetBulk(queryStringParameters);
      case 'POST':
        return await createBookSetBulk(parsedBody || body);
      case 'PUT':
        return await updateBookSetBulk(parsedBody || body);
      case 'DELETE':
        return await deleteBookSetBulk(parsedBody || body);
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

/** GET - Fetch book_set_bulk records (filtered by id, insti_id, bookSetName, class, academicYear, schoolName, added_by) */
const getBookSetBulk = async (queryStringParameters) => {
  console.log('getBookSetBulk called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const bookSetName = params.bookSetName ? cleanParam(params.bookSetName) : null;
    const class_name = params.class ? cleanParam(params.class) : null;
    const academicYear = params.academicYear ? cleanParam(params.academicYear) : null;
    const schoolName = params.schoolName ? cleanParam(params.schoolName) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, bookSetName, `class`, academicYear, schoolName, description, item_id, item_name, subject, quantity, totalAmount, added_by, created_at FROM book_set_bulk WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (bookSetName) {
      query += ' AND bookSetName LIKE ?';
      queryParams.push(`%${bookSetName}%`);
    }
    
    if (class_name) {
      query += ' AND `class` = ?';
      queryParams.push(class_name);
    }
    
    if (academicYear) {
      query += ' AND academicYear = ?';
      queryParams.push(academicYear);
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
      query = 'SELECT id, insti_id, bookSetName, `class`, academicYear, schoolName, description, item_id, item_name, subject, quantity, totalAmount, added_by, created_at FROM book_set_bulk';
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
    console.error('Error in getBookSetBulk:', error);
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

/** POST - Create book_set_bulk record */
const createBookSetBulk = async (body) => {
  let connection;
  try {
    const bookData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating book_set_bulk with data:', bookData);
    
    // Required fields validation
    const requiredFields = ['bookSetName', 'class', 'academicYear', 'schoolName', 'item_id', 'item_name', 'totalAmount', 'added_by'];
    const missingFields = requiredFields.filter(field => !bookData[field] && bookData[field] !== 0);
    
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
    if (isNaN(bookData.totalAmount) || parseFloat(bookData.totalAmount) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'totalAmount must be a positive number' })
      };
    }
    
    // Validate item_id and item_name are valid JSON
    let itemIdJson, itemNameJson;
    try {
      itemIdJson = typeof bookData.item_id === 'string' ? JSON.parse(bookData.item_id) : bookData.item_id;
      itemNameJson = typeof bookData.item_name === 'string' ? JSON.parse(bookData.item_name) : bookData.item_name;
    } catch (jsonError) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'item_id and item_name must be valid JSON' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from bookData (optional)
    let insti_id = bookData.insti_id && bookData.insti_id.trim() 
      ? bookData.insti_id.trim() 
      : null;
    
    // Insert book_set_bulk
    const insertQuery = `
      INSERT INTO book_set_bulk 
      (insti_id, bookSetName, \`class\`, academicYear, schoolName, description, item_id, item_name, subject, quantity, totalAmount, added_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const insertParams = [
      insti_id,
      bookData.bookSetName,
      bookData.class,
      bookData.academicYear,
      bookData.schoolName,
      bookData.description || null,
      JSON.stringify(itemIdJson),
      JSON.stringify(itemNameJson),
      bookData.subject || null,
      bookData.quantity ? BigInt(Math.round(parseFloat(bookData.quantity))) : null,
      BigInt(Math.round(parseFloat(bookData.totalAmount))),
      bookData.added_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Book set bulk created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        totalAmount: bookData.totalAmount
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating book_set_bulk:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update book_set_bulk record */
const updateBookSetBulk = async (body) => {
  let connection;
  try {
    const bookData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating book_set_bulk with data:', bookData);
    
    // Must have id or insti_id to identify the record
    if (!bookData.insti_id && !bookData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update book_set_bulk record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if record exists
    const identifier = bookData.insti_id || bookData.id;
    const identifierField = bookData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM book_set_bulk WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Book set bulk record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (bookData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(bookData.insti_id);
    }
    if (bookData.bookSetName !== undefined) {
      updateFields.push('bookSetName = ?');
      updateParams.push(bookData.bookSetName);
    }
    if (bookData.class !== undefined) {
      updateFields.push('`class` = ?');
      updateParams.push(bookData.class);
    }
    if (bookData.academicYear !== undefined) {
      updateFields.push('academicYear = ?');
      updateParams.push(bookData.academicYear);
    }
    if (bookData.schoolName !== undefined) {
      updateFields.push('schoolName = ?');
      updateParams.push(bookData.schoolName);
    }
    if (bookData.description !== undefined) {
      updateFields.push('description = ?');
      updateParams.push(bookData.description || null);
    }
    if (bookData.item_id !== undefined) {
      try {
        const itemIdJson = typeof bookData.item_id === 'string' ? JSON.parse(bookData.item_id) : bookData.item_id;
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
    if (bookData.item_name !== undefined) {
      try {
        const itemNameJson = typeof bookData.item_name === 'string' ? JSON.parse(bookData.item_name) : bookData.item_name;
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
    if (bookData.subject !== undefined) {
      updateFields.push('subject = ?');
      updateParams.push(bookData.subject || null);
    }
    if (bookData.quantity !== undefined) {
      updateFields.push('quantity = ?');
      updateParams.push(bookData.quantity ? BigInt(Math.round(parseFloat(bookData.quantity))) : null);
    }
    if (bookData.totalAmount !== undefined) {
      const totalAmountValue = parseFloat(bookData.totalAmount);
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
    if (bookData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(bookData.added_by);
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
      UPDATE book_set_bulk 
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
        message: 'Book set bulk record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating book_set_bulk:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete book_set_bulk record(s) */
const deleteBookSetBulk = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting book_set_bulk with data:', deleteData);
    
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
          message: 'id, ids, insti_id, or insti_ids is required to delete book_set_bulk record(s)' 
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
      deleteQuery = `DELETE FROM book_set_bulk WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM book_set_bulk WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM book_set_bulk WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM book_set_bulk WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No book_set_bulk record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Book set bulk record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting book_set_bulk:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

