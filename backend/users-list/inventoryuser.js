import { pool } from './db.js';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

// Helper: Generate unique institution ID (4 characters alphanumeric)
const generateInstiId = () => {
  return crypto.randomBytes(3).toString('base64')
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 4)
    .toUpperCase();
};

// Helper: Generate secure password (6 characters alphanumeric)
const generatePassword = () => {
  return crypto.randomBytes(4).toString('base64')
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 6);
};

// Helper: Clean query parameters
const cleanParam = (param) => {
  if (!param) return param;
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

// JWT Secret (should be in environment variable in production)
const JWT_SECRET = process.env.JWT_SECRET || 'inventory-management-secret-key-change-in-production';
const JWT_EXPIRES_IN = '7d'; // Token expires in 7 days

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
    // Check if this is a login request by path or by examining the parsed body
    // Login endpoint: /inventoryuser/login
    // Login request ONLY has: email, password, role (and optionally instiId)
    // Create user request has: name, email, phone, center_name, city, designation, address, role
    const requestPath = path || (event.requestContext && event.requestContext.path) || '';
    const isLoginPath = requestPath.includes('/login') || (pathParameters && pathParameters.proxy && pathParameters.proxy.includes('login'));
    let isLoginRequest = false;
    
    if (isLoginPath && httpMethod === 'POST') {
      // Explicit login endpoint
      isLoginRequest = true;
      console.log('Login request detected via path:', requestPath);
    } else if (httpMethod === 'POST' && parsedBody) {
      // Try to detect login by body content
      const hasLoginFields = parsedBody.email && parsedBody.password && parsedBody.role;
      const hasCreateFields = parsedBody.name && parsedBody.phone && parsedBody.center_name;
      
      // If it has login fields but NOT create fields, it's a login request
      isLoginRequest = hasLoginFields && !hasCreateFields;
      
      console.log('=== LOGIN DETECTION ===');
      console.log('hasLoginFields:', hasLoginFields, 'Fields:', { 
        email: !!parsedBody.email, 
        password: !!parsedBody.password, 
        role: !!parsedBody.role 
      });
      console.log('hasCreateFields:', hasCreateFields, 'Fields:', { 
        name: !!parsedBody.name, 
        phone: !!parsedBody.phone, 
        center_name: !!parsedBody.center_name 
      });
      console.log('isLoginRequest:', isLoginRequest);
      console.log('Body keys:', parsedBody ? Object.keys(parsedBody) : 'null');
      console.log('Body data:', JSON.stringify(parsedBody, null, 2));
      console.log('=====================');
    } else if (httpMethod === 'POST') {
      console.error('POST request but parsedBody is null or empty. Raw body:', body);
    }
    
    switch (httpMethod) {
      case 'GET':
        return await getInventoryUsers(queryStringParameters);
      case 'POST':
        // If it's a login request, handle as login, otherwise create user
        console.log('=== ROUTING DECISION ===');
        console.log('isLoginRequest:', isLoginRequest);
        console.log('httpMethod:', httpMethod);
        console.log('path:', path);
        console.log('========================');
        if (isLoginRequest) {
          console.log('✅ Routing to loginUser');
          return await loginUser(parsedBody || body);
        }
        console.log('✅ Routing to createInventoryUser');
        return await createInventoryUser(parsedBody || body);
      case 'PUT':
        return await updateInventoryUser(body);
      case 'DELETE':
        return await deleteInventoryUser(body);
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

/** GET - Fetch inventory users (filtered by email, phone, insti_id, or role) */
const getInventoryUsers = async (queryStringParameters) => {
  console.log('getInventoryUsers called with params:', JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    connection = await pool.getConnection();
    const params = queryStringParameters || {};
    
    // Must have at least one filter parameter
    const email = params.email ? cleanParam(params.email) : null;
    const phone = params.phone ? cleanParam(params.phone) : null;
    const insti_id = params.insti_id ? cleanParam(params.insti_id) : null;
    const role = params.role ? cleanParam(params.role) : null;
    
    // Build query with filters
    let query = 'SELECT id, insti_id, name, email, phone, center_name, city, designation, address, role, permissions, create_at FROM inventory_users WHERE 1=1';
    const queryParams = [];
    
    if (email) {
      query += ' AND email = ?';
      queryParams.push(email);
    }
    
    if (phone) {
      query += ' AND phone = ?';
      queryParams.push(phone);
    }
    
    if (insti_id) {
      query += ' AND insti_id = ?';
      queryParams.push(insti_id);
    }
    
    if (role) {
      query += ' AND role = ?';
      queryParams.push(role);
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
    
    query += ' ORDER BY create_at DESC';
    
    console.log('Executing query:', query);
    console.log('With params:', JSON.stringify(queryParams));
    
    const [results] = await connection.execute(query, queryParams);
    
    console.log('Query returned', results.length, 'results');
    
    // Remove password from results and parse permissions JSON
    const sanitizedResults = results.map(user => {
      const { password, ...userWithoutPassword } = user;
      // Parse permissions JSON to array
      if (userWithoutPassword.permissions) {
        try {
          userWithoutPassword.permissions = typeof userWithoutPassword.permissions === 'string' 
            ? JSON.parse(userWithoutPassword.permissions) 
            : userWithoutPassword.permissions;
        } catch (e) {
          console.error('Error parsing permissions JSON:', e);
          userWithoutPassword.permissions = [];
        }
      } else {
        userWithoutPassword.permissions = [];
      }
      return userWithoutPassword;
    });
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(sanitizedResults)
    };
  } catch (error) {
    console.error('Error in getInventoryUsers:', error);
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

/** POST - Login user and return JWT token */
const loginUser = async (body) => {
  let connection;
  try {
    // Body should already be parsed, but handle both cases
    const loginData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Login attempt - Full data received:', JSON.stringify(loginData, null, 2));
    console.log('Login attempt - Email:', loginData?.email, 'Password:', loginData?.password ? '***' : 'MISSING', 'Role:', loginData?.role);
    
    // Validate required fields with specific messages (check for null, undefined, empty string, or whitespace)
    if (!loginData || typeof loginData !== 'object') {
      console.error('Invalid login data - not an object:', loginData);
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          success: false,
          message: 'Invalid request data' 
        })
      };
    }
    
    const emailValue = loginData.email ? String(loginData.email).trim() : '';
    const passwordValue = loginData.password ? String(loginData.password).trim() : '';
    const roleValue = loginData.role ? String(loginData.role).trim() : '';
    
    if (!emailValue) {
      console.error('Email validation failed - empty or missing');
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          success: false,
          message: 'Email is required' 
        })
      };
    }
    
    if (!passwordValue) {
      console.error('Password validation failed - empty or missing');
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          success: false,
          message: 'Password is required' 
        })
      };
    }
    
    if (!roleValue) {
      console.error('Role validation failed - empty or missing:', loginData.role);
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ 
          success: false,
          message: 'Role is required' 
        })
      };
    }
    
    // Use trimmed values for the rest of the function
    loginData.email = emailValue;
    loginData.password = passwordValue;
    loginData.role = roleValue;
    
    connection = await pool.getConnection();
    
    // First, check if email exists
    const emailCheckQuery = `
      SELECT email, role 
      FROM inventory_users 
      WHERE email = ?
    `;
    
    const [emailResults] = await connection.execute(emailCheckQuery, [loginData.email]);
    
    if (emailResults.length === 0) {
      connection.release();
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({ 
          success: false,
          message: 'Email not found' 
        })
      };
    }
    
    // Check if email exists with the selected role
    const roleCheckQuery = `
      SELECT id, insti_id, name, email, phone, center_name, city, designation, 
             address, role, password, permissions, create_at, last_login 
      FROM inventory_users 
      WHERE email = ? AND role = ?
    `;
    
    const [results] = await connection.execute(roleCheckQuery, [emailValue, roleValue]);
    
    if (results.length === 0) {
      connection.release();
      // Email exists but not for this role
      const userRoles = emailResults.map(r => r.role).join(', ');
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({ 
          success: false,
          message: `This email is not registered as ${roleValue}. Available role(s): ${userRoles}` 
        })
      };
    }
    
    const user = results[0];
    
    // Verify password
    if (user.password !== passwordValue) {
      connection.release();
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({ 
          success: false,
          message: 'Incorrect password' 
        })
      };
    }
    
    // Update last login timestamp
    const currentTimestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
    try {
      // Check if last_login column exists, if not, we'll handle it gracefully
      await connection.execute(
        'UPDATE inventory_users SET last_login = ? WHERE id = ?',
        [currentTimestamp, user.id]
      );
    } catch (updateError) {
      // If last_login column doesn't exist, log warning but continue
      console.warn('Could not update last_login (column may not exist):', updateError.message);
    }
    
    // Fetch updated user data including last_login
    const [updatedUserResults] = await connection.execute(
      'SELECT id, insti_id, name, email, phone, center_name, city, designation, address, role, permissions, create_at, last_login FROM inventory_users WHERE id = ?',
      [user.id]
    );
    
    const updatedUser = updatedUserResults[0] || user;
    connection.release();
    
    // Parse permissions JSON
    let permissions = [];
    if (updatedUser.permissions) {
      try {
        permissions = typeof updatedUser.permissions === 'string' 
          ? JSON.parse(updatedUser.permissions) 
          : updatedUser.permissions;
      } catch (e) {
        console.error('Error parsing permissions:', e);
        permissions = [];
      }
    }
    
    // Create JWT token with user tracking data
    const tokenPayload = {
      id: updatedUser.id,
      insti_id: updatedUser.insti_id,
      email: updatedUser.email,
      role: updatedUser.role,
      name: updatedUser.name,
      loginTime: new Date().toISOString()
    };
    
    const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    
    // Remove password from user object
    const { password, ...userWithoutPassword } = updatedUser;
    
    // Log successful login for tracking
    console.log('User logged in successfully:', {
      id: updatedUser.id,
      insti_id: updatedUser.insti_id,
      email: updatedUser.email,
      role: updatedUser.role,
      name: updatedUser.name,
      loginTime: currentTimestamp
    });
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        message: 'Login successful',
        token: token,
        user: {
          ...userWithoutPassword,
          permissions: permissions,
          lastLogin: updatedUser.last_login || currentTimestamp
        }
      })
    };
  } catch (error) {
    if (connection) {
      connection.release();
    }
    console.error('Error in login:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ 
        success: false,
        message: 'Internal Server Error', 
        error: error.message 
      })
    };
  }
};

/** POST - Create inventory user */
const createInventoryUser = async (body) => {
  let connection;
  try {
    const userData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Creating inventory user with data:', userData);
    
    // Required fields validation
    const requiredFields = ['name', 'email', 'phone', 'center_name', 'city', 'designation', 'address', 'role'];
    const missingFields = requiredFields.filter(field => !userData[field]);
    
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
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(userData.email)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid email format' })
      };
    }
    
    // Validate phone (should be numeric)
    if (isNaN(userData.phone) || userData.phone.toString().length < 10) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid phone number' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if email already exists
    const [emailCheck] = await connection.execute(
      'SELECT id FROM inventory_users WHERE email = ?',
      [userData.email]
    );
    
    if (emailCheck.length > 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 409,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Email already exists' })
      };
    }
    
    // Check if phone already exists
    const [phoneCheck] = await connection.execute(
      'SELECT id FROM inventory_users WHERE phone = ?',
      [userData.phone]
    );
    
    if (phoneCheck.length > 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 409,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Phone number already exists' })
      };
    }
    
    // Get insti_id from userData (optional, can be empty/null)
    let insti_id = userData.insti_id && userData.insti_id.trim() 
      ? userData.insti_id.trim() 
      : null;
    
    // If insti_id is provided, check if it's unique
    if (insti_id && insti_id.length > 0) {
      const [instiCheck] = await connection.execute(
        'SELECT id FROM inventory_users WHERE insti_id = ?',
        [insti_id]
      );
      
      if (instiCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Institution ID already exists' })
        };
      }
    }
    
    // Generate unique password
    let password = generatePassword();
    
    // Ensure password is unique
    let passwordExists = true;
    let attempts = 0;
    while (passwordExists && attempts < 10) {
      const [passCheck] = await connection.execute(
        'SELECT id FROM inventory_users WHERE password = ?',
        [password]
      );
      
      if (passCheck.length === 0) {
        passwordExists = false;
      } else {
        password = generatePassword();
        attempts++;
      }
    }
    
    if (passwordExists) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Failed to generate unique password' })
      };
    }
    
    // Insert user
    const insertQuery = `
      INSERT INTO inventory_users 
      (insti_id, name, email, phone, center_name, city, designation, address, role, password, permissions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    // Convert permissions array to JSON string
    const permissionsJson = userData.permissions && Array.isArray(userData.permissions) 
      ? JSON.stringify(userData.permissions) 
      : JSON.stringify([]);
    
    const insertParams = [
      insti_id,
      userData.name,
      userData.email,
      parseInt(userData.phone),
      userData.center_name,
      userData.city,
      userData.designation,
      userData.address,
      userData.role,
      password,
      permissionsJson
    ];
    
    const [result] = await connection.execute(insertQuery, insertParams);
    
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Inventory user created successfully',
        id: result.insertId,
        insti_id: insti_id || null,
        password: password,
        name: userData.name,
        email: userData.email,
        permissions: userData.permissions && Array.isArray(userData.permissions) ? userData.permissions : []
      })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error creating inventory user:', error);
    
    // Handle duplicate key errors
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.message.includes('insti_id')) {
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Institution ID already exists' })
        };
      }
      if (error.message.includes('password')) {
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Password already exists (unlikely, but retry)' })
        };
      }
    }
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** PUT - Update inventory user */
const updateInventoryUser = async (body) => {
  let connection;
  try {
    const userData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Updating inventory user with data:', userData);
    
    // Must have insti_id or id to identify the user
    if (!userData.insti_id && !userData.id) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'insti_id or id is required to update user' })
      };
    }
    
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    // Check if user exists
    const identifier = userData.insti_id || userData.id;
    const identifierField = userData.insti_id ? 'insti_id' : 'id';
    
    const [existingUser] = await connection.execute(
      `SELECT * FROM inventory_users WHERE ${identifierField} = ?`,
      [identifier]
    );
    
    if (existingUser.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'User not found' })
      };
    }
    
    // If email is being updated, check if new email already exists
    if (userData.email && userData.email !== existingUser[0].email) {
      const [emailCheck] = await connection.execute(
        'SELECT id FROM inventory_users WHERE email = ? AND id != ?',
        [userData.email, existingUser[0].id]
      );
      
      if (emailCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Email already exists' })
        };
      }
    }
    
    // If phone is being updated, check if new phone already exists
    if (userData.phone && userData.phone !== existingUser[0].phone) {
      const [phoneCheck] = await connection.execute(
        'SELECT id FROM inventory_users WHERE phone = ? AND id != ?',
        [userData.phone, existingUser[0].id]
      );
      
      if (phoneCheck.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 409,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Phone number already exists' })
        };
      }
    }
    
    // Build dynamic update query
    const updateFields = [];
    const updateParams = [];
    
    if (userData.name !== undefined) {
      updateFields.push('name = ?');
      updateParams.push(userData.name);
    }
    if (userData.email !== undefined) {
      updateFields.push('email = ?');
      updateParams.push(userData.email);
    }
    if (userData.phone !== undefined) {
      updateFields.push('phone = ?');
      updateParams.push(parseInt(userData.phone));
    }
    if (userData.center_name !== undefined) {
      updateFields.push('center_name = ?');
      updateParams.push(userData.center_name);
    }
    if (userData.city !== undefined) {
      updateFields.push('city = ?');
      updateParams.push(userData.city);
    }
    if (userData.designation !== undefined) {
      updateFields.push('designation = ?');
      updateParams.push(userData.designation);
    }
    if (userData.address !== undefined) {
      updateFields.push('address = ?');
      updateParams.push(userData.address);
    }
    if (userData.role !== undefined) {
      updateFields.push('role = ?');
      updateParams.push(userData.role);
    }
    if (userData.permissions !== undefined) {
      // Convert permissions array to JSON string
      const permissionsJson = Array.isArray(userData.permissions) 
        ? JSON.stringify(userData.permissions) 
        : JSON.stringify([]);
      updateFields.push('permissions = ?');
      updateParams.push(permissionsJson);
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
    
    const updateQuery = `UPDATE inventory_users SET ${updateFields.join(', ')} WHERE ${identifierField} = ?`;
    
    await connection.execute(updateQuery, updateParams);
    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Inventory user updated successfully' })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error('Error updating inventory user:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

/** DELETE - Delete inventory user(s) */
const deleteInventoryUser = async (body) => {
  let connection;
  try {
    const deleteData = typeof body === 'string' ? JSON.parse(body) : body;
    console.log('Deleting inventory user with data:', deleteData);
    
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
    
    const deleteQuery = `DELETE FROM inventory_users WHERE ${identifierField} IN (?)`;
    const [result] = await connection.query(deleteQuery, [identifiers]);
    
    connection.release();
    
    if (result.affectedRows === 0) {
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No users found to delete' })
      };
    }
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ 
        message: 'Inventory user(s) deleted successfully',
        deletedCount: result.affectedRows
      })
    };
  } catch (error) {
    if (connection) connection.release();
    console.error('Error deleting inventory user:', error);
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message })
    };
  }
};

