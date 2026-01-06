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
        return await getPurchases(queryStringParameters);
      case 'POST':
        return await createPurchase(parsedBody || body);
      case 'PUT':
        return await updatePurchase(parsedBody || body);
      case 'DELETE':
        return await deletePurchase(parsedBody || body);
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

/** GET - Fetch purchases (filtered by id, insti_id, vendor, created_by, or product) */
const getPurchases = async (queryStringParameters) => {
  console.log('getPurchases called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Must have at least one filter parameter
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const vendor = params.vendor ? cleanParam(params.vendor) : null;
    const created_by = params.created_by ? cleanParam(params.created_by) : null;
    const product = params.product ? cleanParam(params.product) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, vendor, order_date, expected_delivery_date, product, quantity, price, total_amount, notes, created_by, created_at FROM create_purchase WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (vendor) {
      query += ' AND vendor = ?';
      queryParams.push(vendor);
    }
    
    if (created_by) {
      query += ' AND created_by = ?';
      queryParams.push(created_by);
    }
    
    if (product) {
      // product is stored as JSON array, so we need to search within the JSON
      // Using JSON_SEARCH to find the product in the JSON array
      query += ' AND JSON_SEARCH(product, "one", ?) IS NOT NULL';
      queryParams.push(product);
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
    
    query += ' ORDER BY created_at DESC';
    
    console.log('Executing query:', query);
    console.log('With params:', JSON.stringify(queryParams));
    
    const [results] = await connection.execute(query, queryParams);
    
    // Parse JSON fields (product, quantity, price) from string to object
    const parsedResults = results.map(row => ({
      ...row,
      product: row.product ? (typeof row.product === 'string' ? JSON.parse(row.product) : row.product) : null,
      quantity: row.quantity ? (typeof row.quantity === 'string' ? JSON.parse(row.quantity) : row.quantity) : null,
      price: row.price ? (typeof row.price === 'string' ? JSON.parse(row.price) : row.price) : null
    }));
    
    console.log('Query returned', parsedResults.length, 'results');
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(parsedResults)
    };
  } catch (error) {
    console.error('Error in getPurchases:', error);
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

/** POST - Create purchase */
const createPurchase = async (body) => {
  let connection;
  try {
    const purchaseData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating purchase with data:', purchaseData);
    
    // Required fields validation
    const requiredFields = ['vendor', 'order_date', 'product', 'quantity', 'price', 'total_amount', 'created_by'];
    const missingFields = requiredFields.filter(field => {
      if (field === 'product' || field === 'quantity' || field === 'price') {
        // For JSON fields, check if they exist and are valid
        return !purchaseData[field] || (Array.isArray(purchaseData[field]) && purchaseData[field].length === 0);
      }
      return !purchaseData[field];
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
    if (!Array.isArray(purchaseData.product)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'product must be an array' })
      };
    }
    
    if (!Array.isArray(purchaseData.quantity)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'quantity must be an array' })
      };
    }
    
    if (!Array.isArray(purchaseData.price)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'price must be an array' })
      };
    }
    
    // Validate arrays have same length
    if (purchaseData.product.length !== purchaseData.quantity.length || 
        purchaseData.product.length !== purchaseData.price.length) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'product, quantity, and price arrays must have the same length' })
      };
    }
    
    // Validate total_amount is numeric and positive
    if (isNaN(purchaseData.total_amount) || parseFloat(purchaseData.total_amount) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'total_amount must be a positive number' })
      };
    }
    
    // Validate date formats
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(purchaseData.order_date)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'order_date must be in YYYY-MM-DD format' })
      };
    }
    
    if (purchaseData.expected_delivery_date && !dateRegex.test(purchaseData.expected_delivery_date)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'expected_delivery_date must be in YYYY-MM-DD format' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from purchaseData (optional)
    let insti_id = purchaseData.insti_id && purchaseData.insti_id.trim() 
      ? purchaseData.insti_id.trim() 
      : null;
    
    // Insert purchase
    const insertQuery = `
      INSERT INTO create_purchase 
      (insti_id, vendor, order_date, expected_delivery_date, product, quantity, price, total_amount, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    // Convert JSON arrays to JSON strings for storage
    const productJson = JSON.stringify(purchaseData.product);
    const quantityJson = JSON.stringify(purchaseData.quantity);
    const priceJson = JSON.stringify(purchaseData.price);
    
    const insertParams = [
      insti_id,
      purchaseData.vendor,
      purchaseData.order_date,
      purchaseData.expected_delivery_date || null,
      productJson,
      quantityJson,
      priceJson,
      parseInt(purchaseData.total_amount),
      purchaseData.notes || null,
      purchaseData.created_by
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Purchase created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        vendor: purchaseData.vendor,
        order_date: purchaseData.order_date,
        total_amount: purchaseData.total_amount
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating purchase:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update purchase */
const updatePurchase = async (body) => {
  let connection;
  try {
    const purchaseData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating purchase with data:', purchaseData);
    
    // Must have id or insti_id to identify the purchase
    if (!purchaseData.insti_id && !purchaseData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update purchase' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if purchase exists
    const identifier = purchaseData.insti_id || purchaseData.id;
    const identifierField = purchaseData.insti_id ? 'insti_id' : 'id';
    
    const [existingPurchase] = await connection.execute(
      `SELECT * FROM create_purchase WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingPurchase.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Purchase not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (purchaseData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(purchaseData.insti_id);
    }
    if (purchaseData.vendor !== undefined) {
      updateFields.push('vendor = ?');
      updateParams.push(purchaseData.vendor);
    }
    if (purchaseData.order_date !== undefined) {
      // Validate date format
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(purchaseData.order_date)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'order_date must be in YYYY-MM-DD format' })
        };
      }
      updateFields.push('order_date = ?');
      updateParams.push(purchaseData.order_date);
    }
    if (purchaseData.expected_delivery_date !== undefined) {
      if (purchaseData.expected_delivery_date) {
        // Validate date format
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(purchaseData.expected_delivery_date)) {
          await connection.rollback();
          connection.release();
          return {
            statusCode: 400,
            headers: corsHeaders,
            body: JSON.stringify({ message: 'expected_delivery_date must be in YYYY-MM-DD format' })
          };
        }
      }
      updateFields.push('expected_delivery_date = ?');
      updateParams.push(purchaseData.expected_delivery_date || null);
    }
    if (purchaseData.product !== undefined) {
      if (!Array.isArray(purchaseData.product)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'product must be an array' })
        };
      }
      updateFields.push('product = ?');
      updateParams.push(JSON.stringify(purchaseData.product));
    }
    if (purchaseData.quantity !== undefined) {
      if (!Array.isArray(purchaseData.quantity)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'quantity must be an array' })
        };
      }
      updateFields.push('quantity = ?');
      updateParams.push(JSON.stringify(purchaseData.quantity));
    }
    if (purchaseData.price !== undefined) {
      if (!Array.isArray(purchaseData.price)) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'price must be an array' })
        };
      }
      updateFields.push('price = ?');
      updateParams.push(JSON.stringify(purchaseData.price));
    }
    if (purchaseData.total_amount !== undefined) {
      if (isNaN(purchaseData.total_amount) || parseFloat(purchaseData.total_amount) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'total_amount must be a positive number' })
        };
      }
      updateFields.push('total_amount = ?');
      updateParams.push(parseInt(purchaseData.total_amount));
    }
    if (purchaseData.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push(purchaseData.notes || null);
    }
    if (purchaseData.created_by !== undefined) {
      updateFields.push('created_by = ?');
      updateParams.push(purchaseData.created_by);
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
      UPDATE create_purchase 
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
        message: 'Purchase updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating purchase:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete purchase(s) */
const deletePurchase = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting purchase with data:', deleteData);
    
    // Must have id, ids, insti_id, or insti_ids to identify the purchase(s)
    const id = deleteData.id;
    const ids = deleteData.ids; // Array of IDs
    const insti_id = deleteData.insti_id;
    const insti_ids = deleteData.insti_ids; // Array of insti_ids
    
    if (!id && !ids && !insti_id && !insti_ids) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'id, ids, insti_id, or insti_ids is required to delete purchase(s)' 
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
      deleteQuery = `DELETE FROM create_purchase WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM create_purchase WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM create_purchase WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM create_purchase WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No purchase(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Purchase(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting purchase:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

