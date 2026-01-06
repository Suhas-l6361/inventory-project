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
        return await getPreBooking(queryStringParameters);
      case 'POST':
        return await createPreBooking(parsedBody || body);
      case 'PUT':
        return await updatePreBooking(parsedBody || body);
      case 'DELETE':
        return await deletePreBooking(parsedBody || body);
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

/** GET - Fetch preBooking records (filtered by id, insti_id, Name, phone, student_id, schoolName, class, section, added_by) */
const getPreBooking = async (queryStringParameters) => {
  console.log('getPreBooking called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const Name = params.Name ? cleanParam(params.Name) : null;
    const phone = params.phone ? cleanParam(params.phone) : null;
    const student_id = params.student_id ? cleanParam(params.student_id) : null;
    const schoolName = params.schoolName ? cleanParam(params.schoolName) : null;
    const class_name = params.class ? cleanParam(params.class) : null;
    const section = params.section ? cleanParam(params.section) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, Name, phone, student_id, schoolName, `class`, section, item_id, item_name, quantity, total, advance_paid, delivery_expected, notes, isBookSet, isUniformSet, added_by, created_at FROM preBooking WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (Name) {
      query += ' AND Name LIKE ?';
      queryParams.push(`%${Name}%`);
    }
    
    if (phone) {
      query += ' AND phone = ?';
      queryParams.push(BigInt(phone));
    }
    
    if (student_id) {
      query += ' AND student_id = ?';
      queryParams.push(student_id);
    }
    
    if (schoolName) {
      query += ' AND schoolName LIKE ?';
      queryParams.push(`%${schoolName}%`);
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
    
    // If no filters provided, fetch all records
    if (queryParams.length === 0) {
      query = 'SELECT id, insti_id, Name, phone, student_id, schoolName, `class`, section, item_id, item_name, quantity, total, advance_paid, delivery_expected, notes, isBookSet, isUniformSet, added_by, created_at FROM preBooking';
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
    console.error('Error in getPreBooking:', error);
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

/** POST - Create preBooking record */
const createPreBooking = async (body) => {
  let connection;
  try {
    const bookingData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating preBooking with data:', JSON.stringify(bookingData, null, 2));
    
    // Required fields validation (only truly required fields)
    const requiredFields = ['Name', 'item_id', 'item_name', 'total', 'added_by'];
    const missingFields = requiredFields.filter(field => !bookingData[field] && bookingData[field] !== 0);
    
    // Validate advance_paid exists (can be 0 or more)
    if (bookingData.advance_paid === undefined || bookingData.advance_paid === null) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'advance_paid is required (can be 0)' })
      };
    }
    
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
    
    // Validate advance_paid is numeric and non-negative (can be 0)
    const advancePaidValue = parseFloat(bookingData.advance_paid);
    if (isNaN(advancePaidValue) || advancePaidValue < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'advance_paid must be a non-negative number' })
      };
    }
    
    // Validate total is numeric and positive
    if (isNaN(bookingData.total) || parseFloat(bookingData.total) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'total must be a positive number' })
      };
    }
    
    // Validate phone is numeric (if provided)
    if (bookingData.phone && bookingData.phone !== '' && isNaN(bookingData.phone)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'phone must be a valid number' })
      };
    }
    
    // Validate item_id and item_name are valid JSON
    let itemIdJson, itemNameJson;
    try {
      itemIdJson = typeof bookingData.item_id === 'string' ? JSON.parse(bookingData.item_id) : bookingData.item_id;
      itemNameJson = typeof bookingData.item_name === 'string' ? JSON.parse(bookingData.item_name) : bookingData.item_name;
    } catch (jsonError) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'item_id and item_name must be valid JSON' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from bookingData (optional)
    let insti_id = bookingData.insti_id && bookingData.insti_id.trim() 
      ? bookingData.insti_id.trim() 
      : null;
    
    // Calculate total quantity from items
    const totalQuantity = itemIdJson.reduce((sum, item) => sum + (item.quantity || 0), 0);
    
    // Determine if uniform set or book set based on items
    const isUniformSet = bookingData.isUniformSet === true || bookingData.isUniformSet === 'true' || bookingData.isUniformSet === 1;
    const isBookSet = bookingData.isBookSet === true || bookingData.isBookSet === 'true' || bookingData.isBookSet === 1;
    
    // Insert preBooking
    const insertQuery = `
      INSERT INTO preBooking 
      (insti_id, Name, phone, student_id, schoolName, \`class\`, section, item_id, item_name, quantity, total, advance_paid, delivery_expected, notes, isBookSet, isUniformSet, added_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    // Handle phone - convert only if it's a valid number
    let phoneValue = null;
    if (bookingData.phone && bookingData.phone !== '' && bookingData.phone !== 'null' && bookingData.phone !== 'undefined') {
      const phoneNum = String(bookingData.phone).trim();
      if (phoneNum && !isNaN(phoneNum)) {
        phoneValue = BigInt(phoneNum);
      }
    }
    
    const insertParams = [
      insti_id,
      bookingData.Name,
      phoneValue,
      bookingData.student_id || null,
      bookingData.schoolName || null,
      bookingData.class || null,
      bookingData.section || null,
      JSON.stringify(itemIdJson),
      JSON.stringify(itemNameJson),
      BigInt(totalQuantity),
      BigInt(Math.round(parseFloat(bookingData.total))),
      BigInt(Math.round(parseFloat(bookingData.advance_paid))),
      bookingData.delivery_expected || null,
      bookingData.notes || null,
      isBookSet,
      isUniformSet,
      bookingData.added_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Pre-booking created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        total: bookingData.total,
        advance_paid: bookingData.advance_paid,
        isBookSet: isBookSet,
        isUniformSet: isUniformSet
      })
    };
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
        connection.release();
      } catch (rollbackError) {
        console.error('Error rolling back:', rollbackError);
      }
    }
    console.error('Error creating preBooking:', error);
    console.error('Error stack:', error.stack);
    console.error('Error details:', {
      message: error.message,
      code: error.code,
      sqlMessage: error.sqlMessage,
      sql: error.sql
    });
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ 
        message: 'Internal Server Error', 
        error: error.message,
        sqlMessage: error.sqlMessage,
        code: error.code
      })
    };
  }
};

/** PUT - Update preBooking record */
const updatePreBooking = async (body) => {
  let connection;
  try {
    const bookingData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating preBooking with data:', bookingData);
    
    // Must have id or insti_id to identify the record
    if (!bookingData.insti_id && !bookingData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update preBooking record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if record exists
    const identifier = bookingData.insti_id || bookingData.id;
    const identifierField = bookingData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM preBooking WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Pre-booking record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (bookingData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(bookingData.insti_id);
    }
    if (bookingData.Name !== undefined) {
      updateFields.push('Name = ?');
      updateParams.push(bookingData.Name);
    }
    if (bookingData.phone !== undefined) {
      if (bookingData.phone !== null && isNaN(bookingData.phone)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'phone must be a valid number' })
        };
      }
      updateFields.push('phone = ?');
      updateParams.push(bookingData.phone ? BigInt(bookingData.phone) : null);
    }
    if (bookingData.student_id !== undefined) {
      updateFields.push('student_id = ?');
      updateParams.push(bookingData.student_id);
    }
    if (bookingData.schoolName !== undefined) {
      updateFields.push('schoolName = ?');
      updateParams.push(bookingData.schoolName);
    }
    if (bookingData.class !== undefined) {
      updateFields.push('`class` = ?');
      updateParams.push(bookingData.class);
    }
    if (bookingData.section !== undefined) {
      updateFields.push('section = ?');
      updateParams.push(bookingData.section);
    }
    if (bookingData.item_id !== undefined) {
      try {
        const itemIdJson = typeof bookingData.item_id === 'string' ? JSON.parse(bookingData.item_id) : bookingData.item_id;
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
    if (bookingData.item_name !== undefined) {
      try {
        const itemNameJson = typeof bookingData.item_name === 'string' ? JSON.parse(bookingData.item_name) : bookingData.item_name;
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
    if (bookingData.quantity !== undefined) {
      updateFields.push('quantity = ?');
      updateParams.push(bookingData.quantity ? BigInt(Math.round(parseFloat(bookingData.quantity))) : null);
    }
    if (bookingData.total !== undefined) {
      if (isNaN(bookingData.total) || parseFloat(bookingData.total) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'total must be a positive number' })
        };
      }
      updateFields.push('total = ?');
      updateParams.push(BigInt(Math.round(parseFloat(bookingData.total))));
    }
    if (bookingData.advance_paid !== undefined) {
      if (isNaN(bookingData.advance_paid) || parseFloat(bookingData.advance_paid) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'advance_paid must be a positive number' })
        };
      }
      updateFields.push('advance_paid = ?');
      updateParams.push(BigInt(Math.round(parseFloat(bookingData.advance_paid))));
    }
    if (bookingData.delivery_expected !== undefined) {
      updateFields.push('delivery_expected = ?');
      updateParams.push(bookingData.delivery_expected);
    }
    if (bookingData.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push(bookingData.notes || null);
    }
    if (bookingData.isBookSet !== undefined) {
      const isBookSet = bookingData.isBookSet === true || bookingData.isBookSet === 'true' || bookingData.isBookSet === 1;
      updateFields.push('isBookSet = ?');
      updateParams.push(isBookSet);
    }
    if (bookingData.isUniformSet !== undefined) {
      const isUniformSet = bookingData.isUniformSet === true || bookingData.isUniformSet === 'true' || bookingData.isUniformSet === 1;
      updateFields.push('isUniformSet = ?');
      updateParams.push(isUniformSet);
    }
    if (bookingData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(bookingData.added_by);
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
      UPDATE preBooking 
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
        message: 'Pre-booking record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating preBooking:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete preBooking record(s) */
const deletePreBooking = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting preBooking with data:', deleteData);
    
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
          message: 'id, ids, insti_id, or insti_ids is required to delete preBooking record(s)' 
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
      deleteQuery = `DELETE FROM preBooking WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM preBooking WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM preBooking WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM preBooking WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No preBooking record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Pre-booking record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting preBooking:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

