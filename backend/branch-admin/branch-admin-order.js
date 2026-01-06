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
        return await getBranchAdminOrder(queryStringParameters);
      case 'POST':
        return await createBranchAdminOrder(parsedBody || body);
      case 'PUT':
        return await updateBranchAdminOrder(parsedBody || body);
      case 'DELETE':
        return await deleteBranchAdminOrder(parsedBody || body);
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

/** GET - Fetch branch_admin_orders records (filtered by id, insti_id, products, reginal_director_approve, super_admin_approve, reginal_director_rejected, super_admin_rejected, approved_by, or added_by) */
const getBranchAdminOrder = async (queryStringParameters) => {
  console.log('getBranchAdminOrder called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Filter parameters
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const products = params.products ? cleanParam(params.products) : null;
    const reginal_director_approve = params.reginal_director_approve !== undefined ? params.reginal_director_approve : null;
    const super_admin_approve = params.super_admin_approve !== undefined ? params.super_admin_approve : null;
    const reginal_director_rejected = params.reginal_director_rejected !== undefined ? params.reginal_director_rejected : null;
    const super_admin_rejected = params.super_admin_rejected !== undefined ? params.super_admin_rejected : null;
    const approved_by = params.approved_by ? cleanParam(params.approved_by) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters - require at least one filter
    let query = 'SELECT id, insti_id, products, quantity, price, total_amount, delivery_address, payment_method, notes, reginal_director_approve, super_admin_approve, reginal_director_rejected, super_admin_rejected, added_by, approved_by, created_at FROM branch_admin_orders WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (products) {
      // Try to parse as JSON, if it fails, search as string within JSON
      try {
        const productsJson = JSON.parse(products);
        query += ' AND JSON_CONTAINS(products, ?)';
        queryParams.push(JSON.stringify(productsJson));
      } catch (e) {
        // If not valid JSON, search for the string within the JSON
        query += ' AND (JSON_SEARCH(products, "one", ?) IS NOT NULL OR products LIKE ?)';
        queryParams.push(products);
        queryParams.push(`%${products}%`);
      }
    }
    
    if (reginal_director_approve !== null) {
      query += ' AND reginal_director_approve = ?';
      queryParams.push(reginal_director_approve === 'true' || reginal_director_approve === true || reginal_director_approve === 1);
    }
    
    if (super_admin_approve !== null) {
      query += ' AND super_admin_approve = ?';
      queryParams.push(super_admin_approve === 'true' || super_admin_approve === true || super_admin_approve === 1);
    }
    
    if (reginal_director_rejected !== null) {
      query += ' AND reginal_director_rejected = ?';
      queryParams.push(reginal_director_rejected === 'true' || reginal_director_rejected === true || reginal_director_rejected === 1);
    }
    
    if (super_admin_rejected !== null) {
      query += ' AND super_admin_rejected = ?';
      queryParams.push(super_admin_rejected === 'true' || super_admin_rejected === true || super_admin_rejected === 1);
    }
    
    if (approved_by) {
      // approved_by is now JSON, so we need to search within JSON
      try {
        const approvedByJson = JSON.parse(approved_by);
        query += ' AND JSON_CONTAINS(approved_by, ?)';
        queryParams.push(JSON.stringify(approvedByJson));
      } catch (e) {
        // If not valid JSON, search for the string within the JSON
        query += ' AND (JSON_SEARCH(approved_by, "one", ?) IS NOT NULL OR approved_by LIKE ?)';
        queryParams.push(approved_by);
        queryParams.push(`%${approved_by}%`);
      }
    }
    
    if (added_by) {
      query += ' AND added_by = ?';
      queryParams.push(added_by);
    }
    
    // If no filters provided, fetch all orders (for "All Orders" tab)
    // Otherwise require at least one filter parameter
    if (queryParams.length === 0) {
      // Remove WHERE 1=1 and fetch all orders
      query = 'SELECT id, insti_id, products, quantity, price, total_amount, delivery_address, payment_method, notes, reginal_director_approve, super_admin_approve, reginal_director_rejected, super_admin_rejected, added_by, approved_by, created_at FROM branch_admin_orders';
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
    console.error('Error in getBranchAdminOrder:', error);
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

/** POST - Create branch_admin_orders record */
const createBranchAdminOrder = async (body) => {
  let connection;
  try {
    const orderData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating branch_admin_order with data:', orderData);
    
    // Required fields validation
    const requiredFields = ['products', 'quantity', 'price', 'total_amount', 'delivery_address', 'payment_method', 'added_by'];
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
    
    // Validate total_amount is numeric and positive
    if (isNaN(orderData.total_amount) || parseFloat(orderData.total_amount) < 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'total_amount must be a positive number' })
      };
    }
    
    // Validate products, quantity, and price are valid JSON
    let productsJson, quantityJson, priceJson;
    try {
      productsJson = typeof orderData.products === 'string' ? JSON.parse(orderData.products) : orderData.products;
      quantityJson = typeof orderData.quantity === 'string' ? JSON.parse(orderData.quantity) : orderData.quantity;
      priceJson = typeof orderData.price === 'string' ? JSON.parse(orderData.price) : orderData.price;
    } catch (jsonError) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'products, quantity, and price must be valid JSON' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Get insti_id from orderData (optional)
    let insti_id = orderData.insti_id && orderData.insti_id.trim() 
      ? orderData.insti_id.trim() 
      : null;
    
    // Insert branch_admin_orders
    const insertQuery = `
      INSERT INTO branch_admin_orders 
      (insti_id, products, quantity, price, total_amount, delivery_address, payment_method, notes, reginal_director_approve, super_admin_approve, reginal_director_rejected, super_admin_rejected, added_by, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    // Handle approved_by as JSON
    let approvedByJson = null;
    if (orderData.approved_by) {
      try {
        approvedByJson = typeof orderData.approved_by === 'string' 
          ? JSON.parse(orderData.approved_by) 
          : orderData.approved_by;
        approvedByJson = JSON.stringify(approvedByJson);
      } catch (e) {
        // If not valid JSON, store as empty array
        approvedByJson = JSON.stringify([]);
      }
    } else {
      approvedByJson = JSON.stringify([]);
    }
    
    const insertParams = [
      insti_id,
      JSON.stringify(productsJson),
      JSON.stringify(quantityJson),
      JSON.stringify(priceJson),
      parseInt(orderData.total_amount),
      orderData.delivery_address,
      orderData.payment_method,
      orderData.notes || null,
      orderData.reginal_director_approve || false,
      orderData.super_admin_approve || false,
      orderData.reginal_director_rejected || false,
      orderData.super_admin_rejected || false,
      orderData.added_by,
      approvedByJson
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Branch admin order created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        total_amount: orderData.total_amount
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating branch_admin_order:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update branch_admin_orders record */
const updateBranchAdminOrder = async (body) => {
  let connection;
  try {
    const orderData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating branch_admin_order with data:', orderData);
    
    // Must have id or insti_id to identify the order record
    if (!orderData.insti_id && !orderData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update branch_admin_order record' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if order record exists
    const identifier = orderData.insti_id || orderData.id;
    const identifierField = orderData.insti_id ? 'insti_id' : 'id';
    
    const [existingRecord] = await connection.execute(
      `SELECT * FROM branch_admin_orders WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingRecord.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Branch admin order record not found' })
      };
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (orderData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(orderData.insti_id);
    }
    if (orderData.products !== undefined) {
      try {
        const productsJson = typeof orderData.products === 'string' ? JSON.parse(orderData.products) : orderData.products;
        updateFields.push('products = ?');
        updateParams.push(JSON.stringify(productsJson));
      } catch (jsonError) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'products must be valid JSON' })
        };
      }
    }
    if (orderData.quantity !== undefined) {
      try {
        const quantityJson = typeof orderData.quantity === 'string' ? JSON.parse(orderData.quantity) : orderData.quantity;
        updateFields.push('quantity = ?');
        updateParams.push(JSON.stringify(quantityJson));
      } catch (jsonError) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'quantity must be valid JSON' })
        };
      }
    }
    if (orderData.price !== undefined) {
      try {
        const priceJson = typeof orderData.price === 'string' ? JSON.parse(orderData.price) : orderData.price;
        updateFields.push('price = ?');
        updateParams.push(JSON.stringify(priceJson));
      } catch (jsonError) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'price must be valid JSON' })
        };
      }
    }
    if (orderData.total_amount !== undefined) {
      if (isNaN(orderData.total_amount) || parseFloat(orderData.total_amount) < 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'total_amount must be a positive number' })
        };
      }
      updateFields.push('total_amount = ?');
      updateParams.push(parseInt(orderData.total_amount));
    }
    if (orderData.delivery_address !== undefined) {
      updateFields.push('delivery_address = ?');
      updateParams.push(orderData.delivery_address);
    }
    if (orderData.payment_method !== undefined) {
      updateFields.push('payment_method = ?');
      updateParams.push(orderData.payment_method);
    }
    if (orderData.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push(orderData.notes || null);
    }
    if (orderData.reginal_director_approve !== undefined) {
      updateFields.push('reginal_director_approve = ?');
      updateParams.push(orderData.reginal_director_approve === 'true' || orderData.reginal_director_approve === true || orderData.reginal_director_approve === 1);
    }
    if (orderData.super_admin_approve !== undefined) {
      updateFields.push('super_admin_approve = ?');
      // Convert to boolean then to 1/0 for MySQL - handle all possible true values
      const approveValue = orderData.super_admin_approve === 'true' || 
                         orderData.super_admin_approve === true || 
                         orderData.super_admin_approve === 1 || 
                         orderData.super_admin_approve === '1' ||
                         String(orderData.super_admin_approve).toLowerCase() === 'true';
      const finalValue = approveValue ? 1 : 0;
      updateParams.push(finalValue);
      console.log('Setting super_admin_approve to:', finalValue, 'from input:', orderData.super_admin_approve, 'type:', typeof orderData.super_admin_approve);
    }
    if (orderData.reginal_director_rejected !== undefined) {
      updateFields.push('reginal_director_rejected = ?');
      updateParams.push(orderData.reginal_director_rejected === 'true' || orderData.reginal_director_rejected === true || orderData.reginal_director_rejected === 1);
    }
    if (orderData.super_admin_rejected !== undefined) {
      updateFields.push('super_admin_rejected = ?');
      updateParams.push(orderData.super_admin_rejected === 'true' || orderData.super_admin_rejected === true || orderData.super_admin_rejected === 1);
    }
    if (orderData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(orderData.added_by);
    }
    if (orderData.approved_by !== undefined) {
      // approved_by is now JSON, so handle it as JSON
      try {
        const approvedByJson = typeof orderData.approved_by === 'string' 
          ? JSON.parse(orderData.approved_by) 
          : orderData.approved_by;
        updateFields.push('approved_by = ?');
        updateParams.push(JSON.stringify(approvedByJson));
      } catch (e) {
        // If not valid JSON, store as empty array
        updateFields.push('approved_by = ?');
        updateParams.push(JSON.stringify([]));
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
      UPDATE branch_admin_orders 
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
        message: 'Branch admin order record updated successfully',
        [identifierField]: identifier
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating branch_admin_order:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete branch_admin_orders record(s) */
const deleteBranchAdminOrder = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting branch_admin_order with data:', deleteData);
    
    // Must have id, ids, insti_id, or insti_ids to identify the order record(s)
    const id = deleteData.id;
    const ids = deleteData.ids; // Array of IDs
    const insti_id = deleteData.insti_id;
    const insti_ids = deleteData.insti_ids; // Array of insti_ids
    
    if (!id && !ids && !insti_id && !insti_ids) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'id, ids, insti_id, or insti_ids is required to delete branch_admin_order record(s)' 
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
      deleteQuery = `DELETE FROM branch_admin_orders WHERE id IN (${placeholders})`;
      deleteParams = ids.map(id => parseInt(id));
    } else if (insti_ids && Array.isArray(insti_ids) && insti_ids.length > 0) {
      // Delete multiple by insti_ids
      const placeholders = insti_ids.map(() => '?').join(',');
      deleteQuery = `DELETE FROM branch_admin_orders WHERE insti_id IN (${placeholders})`;
      deleteParams = insti_ids;
    } else if (id) {
      // Delete single by ID
      deleteQuery = 'DELETE FROM branch_admin_orders WHERE id = ?';
      deleteParams = [parseInt(id)];
    } else if (insti_id) {
      // Delete single by insti_id
      deleteQuery = 'DELETE FROM branch_admin_orders WHERE insti_id = ?';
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
        body: JSON.stringify({ message: 'No branch_admin_order record(s) found to delete' })
      };
    }
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: `Branch admin order record(s) deleted successfully`,
        affectedRows: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error deleting branch_admin_order:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

