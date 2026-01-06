import { pool } from './db.js';
import jwt from 'jsonwebtoken';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

// JWT Secret (should match the one used in login)
const JWT_SECRET = process.env.JWT_SECRET || 'inventory-management-secret-key-change-in-production';

// Helper: Clean query parameters
const cleanParam = (param) => {
  if (!param) return param;
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

// Helper: Extract user from JWT token in headers
const getUserFromToken = (event) => {
  try {
    const headers = event.headers || {};
    const authHeader = headers.Authorization || headers.authorization || '';
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    
    const token = authHeader.replace('Bearer ', '').trim();
    if (!token) {
      return null;
    }
    
    const decoded = jwt.verify(token, JWT_SECRET);
    return decoded;
  } catch (error) {
    console.error('Error decoding JWT token:', error);
    return null;
  }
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
        return await getProducts(queryStringParameters);
      case 'POST':
        return await createProduct(parsedBody || body, event);
      case 'PUT':
        return await updateProduct(parsedBody || body);
      case 'DELETE':
        return await deleteProduct(parsedBody || body);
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

/** GET - Fetch products (filtered by insti_id, product_name, product_code, barcode, or vendor) */
const getProducts = async (queryStringParameters) => {
  console.log('getProducts called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Must have at least one filter parameter
    const id = params.id ? cleanParam(params.id) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const product_name = params.product_name ? cleanParam(params.product_name) : null;
    const product_type = params.product_type ? cleanParam(params.product_type) : null;
    const product_code = params.product_code ? cleanParam(params.product_code) : null;
    const vendor = params.vendor ? cleanParam(params.vendor) : null;
    const added_by = params.added_by ? cleanParam(params.added_by) : null;
    
    // Build query with filters - include all new fields
    let query = 'SELECT id, insti_id, product_name, compulsory_discription, product_type, unites, valid_from, valid_to, product_code, barcode, category, vendor, mrp, discount, discount_price, additional_discount, gst, selling_price, is_manual, description, added_by, kg, length, width, created_at FROM product_list WHERE 1=1';
    const queryParams = [];
    
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id));
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (product_name) {
      query += ' AND product_name LIKE ?';
      queryParams.push(`%${product_name}%`);
    }
    
    if (product_type) {
      query += ' AND product_type = ?';
      queryParams.push(product_type);
    }
    
    if (product_code) {
      query += ' AND product_code = ?';
      queryParams.push(product_code);
    }
    
    if (vendor) {
      query += ' AND vendor = ?';
      queryParams.push(vendor);
    }
    
    if (added_by) {
      query += ' AND added_by = ?';
      queryParams.push(added_by);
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
    
    console.log('Query returned', results.length, 'results');
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(results)
    };
  } catch (error) {
    console.error('Error in getProducts:', error);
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

/** POST - Create product */
const createProduct = async (body, event) => {
  let connection;
  try {
    const productData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating product with data:', productData);
    
    // Get user from JWT token for added_by field
    const userFromToken = getUserFromToken(event);
    const addedBy = userFromToken ? (userFromToken.name || userFromToken.email || null) : null;
    
    // Override added_by from productData with the one from auth token
    if (addedBy) {
      productData.added_by = addedBy;
    }
    
    // Required fields validation - updated for new schema
    const requiredFields = ['product_name', 'product_code', 'unites'];
    const missingFields = requiredFields.filter(field => !productData[field]);
    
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
    
    // Validate numeric fields if provided (should be numeric and positive)
    const numericFields = ['mrp', 'discount', 'discount_price', 'additional_discount', 'selling_price'];
    for (const field of numericFields) {
      if (productData[field] !== undefined && productData[field] !== null && productData[field] !== '') {
        const value = typeof productData[field] === 'string' ? parseFloat(productData[field]) : productData[field];
        if (isNaN(value) || value < 0) {
          return {
            statusCode: 400,
            headers: corsHeaders,
            body: JSON.stringify({ message: `Invalid ${field}. Must be a positive number` })
          };
        }
      }
    }
    
    // Validate compulsory_discription - should be array that can be converted to JSON
    let compulsoryDiscriptionJson = null;
    if (productData.compulsory_discription !== undefined && productData.compulsory_discription !== null) {
      try {
        // If it's already a string (JSON), parse it first
        const parsed = typeof productData.compulsory_discription === 'string' 
          ? JSON.parse(productData.compulsory_discription) 
          : productData.compulsory_discription;
        // Ensure it's an array
        if (Array.isArray(parsed)) {
          compulsoryDiscriptionJson = JSON.stringify(parsed);
        } else {
          return {
            statusCode: 400,
            headers: corsHeaders,
            body: JSON.stringify({ message: 'compulsory_discription must be an array' })
          };
        }
      } catch (e) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Invalid compulsory_discription format. Must be a valid JSON array' })
        };
      }
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if product_code already exists
    const [codeCheck] = await connection.execute(
      'SELECT id FROM product_list WHERE product_code = ?',
      [productData.product_code]
    );
    
    if (codeCheck.length > 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 409,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Product code already exists' })
      };
    }
    
    // Check if barcode already exists (if provided)
    if (productData.barcode && productData.barcode.trim()) {
      const [barcodeCheck] = await connection.execute(
        'SELECT id FROM product_list WHERE barcode = ?',
        [productData.barcode.trim()]
      );
      
      if (barcodeCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Barcode already exists' })
        };
      }
    }
    
    // Get insti_id from productData (optional, can be empty/null)
    let insti_id = productData.insti_id && productData.insti_id.trim() 
      ? productData.insti_id.trim() 
      : null;
    
    // If insti_id is provided, check if it's unique (if needed)
    // Note: insti_id is not unique in the schema, so we skip uniqueness check
    
    // Insert product - updated for new schema (status column doesn't exist in table)
    const insertQuery = `
      INSERT INTO product_list 
      (insti_id, product_name, compulsory_discription, product_type, unites, valid_from, valid_to, product_code, barcode, category, vendor, mrp, discount, discount_price, additional_discount, gst, selling_price, is_manual, description, added_by, kg, length, width)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const insertParams = [
      insti_id,
      productData.product_name,
      compulsoryDiscriptionJson,
      productData.product_type || null,
      productData.unites, // Required field
      productData.valid_from || null,
      productData.valid_to || null,
      productData.product_code,
      productData.barcode || null,
      productData.category || null,
      productData.vendor || null,
      productData.mrp ? BigInt(Math.round(parseFloat(productData.mrp))) : null,
      productData.discount ? BigInt(Math.round(parseFloat(productData.discount))) : null,
      productData.discount_price ? BigInt(Math.round(parseFloat(productData.discount_price))) : null,
      productData.additional_discount ? BigInt(Math.round(parseFloat(productData.additional_discount))) : null,
      productData.gst ? String(productData.gst) : null,
      productData.selling_price ? BigInt(Math.round(parseFloat(productData.selling_price))) : null,
      productData.is_manual !== undefined ? Boolean(productData.is_manual) : false,
      productData.description || null,
      productData.added_by || null, // Should come from auth
      productData.kg || null,
      productData.length || null,
      productData.width || null
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Product created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        product_name: productData.product_name,
        product_code: productData.product_code
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating product:', error);
    console.error('Error code:', error.code);
    console.error('Error message:', error.message);
    console.error('Error sqlMessage:', error.sqlMessage);
    
    // Handle duplicate key errors
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.message.includes('product_code')) {
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Product code already exists' })
        };
      }
      if (error.message.includes('barcode')) {
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Barcode already exists' })
        };
      }
    }
    
    // Handle database column errors (missing columns)
    if (error.code === 'ER_BAD_FIELD_ERROR' || error.message.includes('Unknown column')) {
      console.error('Database column error details:', {
        code: error.code,
        message: error.message,
        sqlMessage: error.sqlMessage
      });
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'Database schema error: Missing column(s). Please ensure all required columns exist in the database.',
          error: error.sqlMessage || error.message
        })
      };
    }
    
    // Handle SQL syntax errors
    if (error.code === 'ER_PARSE_ERROR' || error.code === 'ER_SYNTAX_ERROR') {
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ 
          message: 'SQL syntax error',
          error: error.sqlMessage || error.message
        })
      };
    }
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ 
        message: 'Internal Server Error', 
        error: error.sqlMessage || error.message,
        code: error.code
      })
    };
  }
};

/** PUT - Update product */
const updateProduct = async (body) => {
  let connection;
  try {
    const productData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating product with data:', productData);
    
    // Must have id or insti_id to identify the product
    if (!productData.insti_id && !productData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update product' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if product exists
    const identifier = productData.insti_id || productData.id;
    const identifierField = productData.insti_id ? 'insti_id' : 'id';
    
    const [existingProduct] = await connection.execute(
      `SELECT * FROM product_list WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingProduct.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Product not found' })
      };
    }
    
    // If product_code is being updated, check if new code already exists
    if (productData.product_code && productData.product_code !== existingProduct[0].product_code) {
      const [codeCheck] = await connection.execute(
        'SELECT id FROM product_list WHERE product_code = ? AND id != ?',
        [productData.product_code, existingProduct[0].id]
      );
      
      if (codeCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Product code already exists' })
        };
      }
    }
    
    // If barcode is being updated, check if new barcode already exists
    if (productData.barcode && productData.barcode !== existingProduct[0].barcode) {
      const [barcodeCheck] = await connection.execute(
        'SELECT id FROM product_list WHERE barcode = ? AND id != ?',
        [productData.barcode, existingProduct[0].id]
      );
      
      if (barcodeCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Barcode already exists' })
        };
      }
    }
    
    // Build dynamic update query - updated for new schema
    const updateFields = [];
    const updateParams = [];
    
    if (productData.insti_id !== undefined) {
      updateFields.push('insti_id = ?');
      updateParams.push(productData.insti_id);
    }
    if (productData.product_name !== undefined) {
      updateFields.push('product_name = ?');
      updateParams.push(productData.product_name);
    }
    if (productData.compulsory_discription !== undefined && productData.compulsory_discription !== null) {
      try {
        const parsed = typeof productData.compulsory_discription === 'string' 
          ? JSON.parse(productData.compulsory_discription) 
          : productData.compulsory_discription;
        if (Array.isArray(parsed)) {
          updateFields.push('compulsory_discription = ?');
          updateParams.push(JSON.stringify(parsed));
        }
      } catch (e) {
        // Skip invalid JSON
      }
    }
    if (productData.product_type !== undefined) {
      updateFields.push('product_type = ?');
      updateParams.push(productData.product_type);
    }
    if (productData.unites !== undefined) {
      updateFields.push('unites = ?');
      updateParams.push(productData.unites);
    }
    if (productData.valid_from !== undefined) {
      updateFields.push('valid_from = ?');
      updateParams.push(productData.valid_from || null);
    }
    if (productData.valid_to !== undefined) {
      updateFields.push('valid_to = ?');
      updateParams.push(productData.valid_to || null);
    }
    if (productData.product_code !== undefined) {
      updateFields.push('product_code = ?');
      updateParams.push(productData.product_code);
    }
    if (productData.barcode !== undefined) {
      updateFields.push('barcode = ?');
      updateParams.push(productData.barcode);
    }
    if (productData.category !== undefined) {
      updateFields.push('category = ?');
      updateParams.push(productData.category);
    }
    if (productData.vendor !== undefined) {
      updateFields.push('vendor = ?');
      updateParams.push(productData.vendor);
    }
    if (productData.mrp !== undefined && productData.mrp !== null && productData.mrp !== '') {
      updateFields.push('mrp = ?');
      updateParams.push(BigInt(Math.round(parseFloat(productData.mrp))));
    }
    if (productData.discount !== undefined && productData.discount !== null && productData.discount !== '') {
      updateFields.push('discount = ?');
      updateParams.push(BigInt(Math.round(parseFloat(productData.discount))));
    }
    if (productData.discount_price !== undefined && productData.discount_price !== null && productData.discount_price !== '') {
      updateFields.push('discount_price = ?');
      updateParams.push(BigInt(Math.round(parseFloat(productData.discount_price))));
    }
    if (productData.additional_discount !== undefined && productData.additional_discount !== null && productData.additional_discount !== '') {
      updateFields.push('additional_discount = ?');
      updateParams.push(BigInt(Math.round(parseFloat(productData.additional_discount))));
    }
    if (productData.gst !== undefined) {
      updateFields.push('gst = ?');
      updateParams.push(productData.gst ? String(productData.gst) : null);
    }
    if (productData.selling_price !== undefined && productData.selling_price !== null && productData.selling_price !== '') {
      updateFields.push('selling_price = ?');
      updateParams.push(BigInt(Math.round(parseFloat(productData.selling_price))));
    }
    if (productData.is_manual !== undefined) {
      updateFields.push('is_manual = ?');
      updateParams.push(Boolean(productData.is_manual));
    }
    // Note: status column doesn't exist in the table schema
    if (productData.description !== undefined) {
      updateFields.push('description = ?');
      updateParams.push(productData.description);
    }
    if (productData.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(productData.added_by || null);
    }
    if (productData.kg !== undefined) {
      updateFields.push('kg = ?');
      updateParams.push(productData.kg || null);
    }
    if (productData.length !== undefined) {
      updateFields.push('length = ?');
      updateParams.push(productData.length || null);
    }
    if (productData.width !== undefined) {
      updateFields.push('width = ?');
      updateParams.push(productData.width || null);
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
    
    const updateQuery = `UPDATE product_list SET ${updateFields.join(', ')} WHERE ${identifierField} = ?`;
    
    await connection.execute(updateQuery, updateParams);
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Product updated successfully' })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating product:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete product(s) */
const deleteProduct = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting product with data:', deleteData);
    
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
    
    const deleteQuery = `DELETE FROM product_list WHERE ${identifierField} IN (?)`;
    const [result] = await connection.query(deleteQuery, [identifiers]);
    
    connection.release();
    
    if (result.affectedRows === 0) {
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No products found to delete' })
      };
    }
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ 
        message: 'Product(s) deleted successfully',
        deletedCount: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) connection.release();
    console.error('Error deleting product:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

