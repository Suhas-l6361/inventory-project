import { pool } from './db.js';
import admin from 'firebase-admin';
import { getApps } from 'firebase-admin/app';
import fetch from 'node-fetch';
import dotenv from 'dotenv';
dotenv.config();

// Initialize Firebase Admin SDK (only if credentials are available)
let firebaseInitialized = false;
if (!getApps().length) {
  try {
    const firebaseSaJson = process.env.FIREBASE_SA_JSON;
    if (firebaseSaJson && firebaseSaJson.trim() !== '') {
      const serviceAccount = JSON.parse(
        Buffer.from(firebaseSaJson, 'base64').toString()
      );
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      firebaseInitialized = true;
      console.log("Firebase Admin SDK initialized successfully");
    } else {
      console.warn("FIREBASE_SA_JSON not set - Firebase Admin features will be disabled");
    }
  } catch (error) {
    console.error("Error initializing Firebase Admin SDK:", error);
    firebaseInitialized = false;
  }
} else {
  firebaseInitialized = true;
}

// CORS headers
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Requested-With",
  "Access-Control-Max-Age": "86400",
  "Content-Type": "application/json",
};

// Email validation function
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// Helper function to clean query parameters (remove quotes and trim)
const cleanParam = (param) => {
  if (!param) return param;
  // Remove surrounding quotes (single or double) and trim whitespace
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

// Main handler function
export const handler = async (event) => {
  console.log("Incoming request:", JSON.stringify(event, null, 2));
  const { httpMethod, body, queryStringParameters, path, rawPath } = event;
  
  // Handle favicon.ico requests
  if (httpMethod === "GET" && (path === "/favicon.ico" || rawPath === "/favicon.ico")) {
    return {
      statusCode: 204,
      headers: corsHeaders,
      body: ""
    };
  }
  
  // Handle OPTIONS request for CORS preflight
  if (httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: "CORS OK" })
    };
  }
  
  console.log("Processing", httpMethod, "request");
  console.log("Query parameters:", JSON.stringify(queryStringParameters));
  
  try {
    switch (httpMethod) {
      case "GET":
        return await getUsers(queryStringParameters);
      case "POST":
        return await loginUser(body);
      case "PUT":
        return await updateUser(body);
      case "DELETE":
        return await deleteUser(body);
      default:
        return {
          statusCode: 405,
          headers: corsHeaders,
          body: JSON.stringify({ message: "Method Not Allowed" })
        };
    }
  } catch (error) {
    console.error("Error handling request:", error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};

/** GET - Fetch users (filter by firebase_uid, name, or email) */
const getUsers = async (queryStringParameters) => {
  console.log("getUsers called with params:", JSON.stringify(queryStringParameters));
  
  let connection;
  try {
    // Add timeout for getting connection with proper cleanup
    let timeoutId;
    try {
      connection = await Promise.race([
        pool.getConnection(),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('Connection timeout')), 30000);
        })
      ]);
      if (timeoutId) clearTimeout(timeoutId);
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      throw err;
    }
    
    const params = queryStringParameters || {};
    console.log("Processing params:", JSON.stringify(params));
    
    // Match personal/login.js pattern exactly
    let query, queryParams;
    
    if (params && params.firebase_uid) {
      // Filter by firebase_uid (exact match) - like personal/login.js
      const cleanedUid = cleanParam(params.firebase_uid);
      console.log("Filtering by firebase_uid:", cleanedUid);
      query = "SELECT * FROM users WHERE firebase_uid = ?";
      queryParams = [cleanedUid];
    } else if (params && params.name) {
      // Filter by name (partial match)
      const cleanedName = cleanParam(params.name);
      console.log("Filtering by name:", cleanedName);
      query = "SELECT * FROM users WHERE name LIKE ?";
      queryParams = [`%${cleanedName}%`];
    } else if (params && params.email) {
      // Filter by email (exact match)
      const cleanedEmail = cleanParam(params.email);
      console.log("Filtering by email:", cleanedEmail);
      query = "SELECT * FROM users WHERE email = ?";
      queryParams = [cleanedEmail];
    } else if (params && (params.admin === 'true' || params.admin === '1')) {
      // Admin can fetch all users
      console.log("Admin request - returning all users");
      query = "SELECT * FROM users ORDER BY created_at DESC";
      queryParams = [];
    } else {
      // No filter provided - return ALL users (like personal/login.js)
      console.log("No filter provided - returning all users");
      query = "SELECT * FROM users";
      queryParams = [];
    }
    
    console.log("Executing query:", query);
    console.log("With params:", JSON.stringify(queryParams));
    
    // Use execute like personal/login.js does
    const [results] = await connection.execute(query, queryParams);
    
    console.log("Query returned", results.length, "results");
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(results),
    };
  } catch (error) {
    console.error("Error in getUsers:", error);
    console.error("Error stack:", error.stack);
    
    // Handle specific connection errors
    if (error.message.includes('timeout') || error.message.includes('Too many connections')) {
      return {
        statusCode: 503,
        headers: corsHeaders,
        body: JSON.stringify({
          message: "Service temporarily unavailable. Please try again in a moment.",
          error: "Connection pool exhausted"
        }),
      };
    }
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        message: "Internal Server Error",
        error: error.message
      }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (releaseError) {
        console.error("Error releasing connection:", releaseError);
      }
    }
  }
};

/** POST - Login user */
const loginUser = async (body) => {
  try {
    const { email, password } = JSON.parse(body || "{}");
    
    console.log("Login attempt for email:", email);
    
    // Input validation
    if (!email || !password) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: "Email and password required." })
      };
    }
    
    if (!isValidEmail(email)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: "Invalid email format." })
      };
    }

    // Check if Firebase API key is available
    const apiKey = process.env.FIREBASE_API_KEY;
    if (!apiKey) {
      console.error("FIREBASE_API_KEY not found in environment variables");
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ error: "Server configuration error." })
      };
    }

    // Firebase Auth REST API call
    console.log("Calling Firebase Auth REST API");
    const fbRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
      {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ 
          email, 
          password, 
          returnSecureToken: true 
        }),
      }
    );
    
    const fbData = await fbRes.json();
    console.log("Firebase response status:", fbRes.status);
    
    if (!fbRes.ok) {
      let msg = "Incorrect email or password.";
      if (fbData?.error?.message) {
        const errorMsg = fbData.error.message;
        if (errorMsg.includes("EMAIL_NOT_FOUND")) {
          msg = "Email not found. Please check your email address.";
        } else if (errorMsg.includes("INVALID_PASSWORD")) {
          msg = "Incorrect password. Please try again.";
        } else if (errorMsg.includes("TOO_MANY_ATTEMPTS_TRY_LATER")) {
          msg = "Too many failed attempts. Please try again later.";
        } else if (errorMsg.includes("USER_DISABLED")) {
          msg = "Account has been disabled. Please contact support.";
        } else if (errorMsg.includes("INVALID_EMAIL")) {
          msg = "Invalid email format.";
        }
      }
      console.log("Firebase auth failed:", msg);
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({ error: msg })
      };
    }
    
    // Get Firebase user record (only if Firebase is initialized)
    if (!firebaseInitialized) {
      console.error("Firebase Admin SDK not initialized");
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ error: "Server configuration error: Firebase not initialized." })
      };
    }
    
    const userRecord = await admin.auth().getUser(fbData.localId);
    console.log("Firebase user found:", userRecord.uid);

    // Database lookup
    console.log("Looking up user in database");
    let connection = await pool.getConnection();
    try {
      const [rows] = await connection.execute(
        "SELECT * FROM users WHERE firebase_uid = ? LIMIT 1", 
        [userRecord.uid]
      );
      
      if (!rows.length) {
        console.log("User not found in database for firebase_uid:", userRecord.uid);
        connection.release();
        return {
          statusCode: 404,
          headers: corsHeaders,
          body: JSON.stringify({ error: "User not found in database." })
        };
      }
      
      const user = rows[0];
      console.log("User found in database:", user.name, user.user_type);

      // Check if user is active
      if (user.is_active !== 1) {
        console.log("User account is deactivated:", user.email);
        connection.release();
        return {
          statusCode: 403,
          headers: corsHeaders,
          body: JSON.stringify({ error: "Account is deactivated. Please contact support." })
        };
      }

      // Update last login timestamp (optional)
      try {
        await connection.execute(
          "UPDATE users SET last_login = NOW() WHERE firebase_uid = ?",
          [userRecord.uid]
        );
        console.log("Updated last login timestamp");
      } catch (updateError) {
        console.warn("Failed to update last login timestamp:", updateError.message);
        // Don't fail the login if this update fails
      }

      // Respond with token + user data
      const responseData = {
        message: "Login successful",
        token: fbData.idToken,
        user: {
          firebase_uid: user.firebase_uid,
          email: user.email,
          name: user.name,
          user_type: user.user_type,
          phone_number: user.phone_number,
          is_active: user.is_active,
          created_at: user.created_at,
          last_login: user.last_login,
        },
      };

      console.log("Login successful for:", user.email, "User type:", user.user_type);
      connection.release();
      
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify(responseData)
      };
    } finally {
      if (connection) connection.release();
    }
    
  } catch (error) {
    console.error("Login error:", error);
    
    // Handle specific error types
    if (error.code === 'ECONNREFUSED') {
      return {
        statusCode: 503,
        headers: corsHeaders,
        body: JSON.stringify({ error: "Database connection failed. Please try again." })
      };
    }
    
    if (error.name === 'SyntaxError' && error.message.includes('JSON')) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: "Invalid request format." })
      };
    }
    
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: "Internal server error. Please try again." })
    };
  }
};

/** PUT - Update user */
const updateUser = async (body) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const userObj = typeof body === 'string' ? JSON.parse(body) : body;
    const { firebase_uid, email, name, phone_number, is_google_account } = userObj;

    if (!firebase_uid) {
      connection.release();
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: "firebase_uid is required" })
      };
    }

    // Check if user exists
    const [rows] = await connection.execute(
      "SELECT * FROM users WHERE firebase_uid = ?",
      [firebase_uid]
    );
    
    if (rows.length === 0) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: "User not found" })
      };
    }

    // If the email is changing, check if it's already used by another user
    if (email && email !== rows[0].email) {
      const [existingEmail] = await connection.execute(
        "SELECT firebase_uid FROM users WHERE email = ? AND firebase_uid <> ?",
        [email, firebase_uid]
      );
      if (existingEmail.length > 0) {
        await connection.rollback();
        connection.release();
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ message: "Email already in use" })
        };
      }
    }

    // Build dynamic update query
    const updateFields = [];
    const params = [];

    if (name !== undefined) {
      updateFields.push('name = ?');
      params.push(name);
    }
    if (email !== undefined) {
      updateFields.push('email = ?');
      params.push(email);
    }
    if (phone_number !== undefined) {
      updateFields.push('phone_number = ?');
      params.push(phone_number);
    }
    if (is_google_account !== undefined) {
      updateFields.push('is_google_account = ?');
      params.push(is_google_account ? 1 : 0);
    }

    updateFields.push('updated_at = NOW()');
    params.push(firebase_uid);

    if (updateFields.length === 1) {
      await connection.rollback();
      connection.release();
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: "No fields to update" })
      };
    }

    const query = `UPDATE users SET ${updateFields.join(', ')} WHERE firebase_uid = ?`;
    await connection.execute(query, params);

    // Update Firebase email if provided (only if Firebase is initialized)
    if (email && firebaseInitialized) {
      try {
        await admin.auth().updateUser(firebase_uid, { email: email });
        console.log("Updated Firebase email");
      } catch (firebaseError) {
        console.error("Error updating Firebase email:", firebaseError);
        // Don't fail the update if Firebase update fails
      }
    }

    await connection.commit();
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: "User updated successfully" })
    };
  } catch (error) {
    if (connection) {
      await connection.rollback();
      connection.release();
    }
    console.error("Error updating user:", error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};

/** DELETE - Delete user(s) */
const deleteUser = async (body) => {
  const connection = await pool.getConnection();
  try {
    const firebaseUids = typeof body === 'string' ? JSON.parse(body) : body;
    
    if (!Array.isArray(firebaseUids) || firebaseUids.length === 0) {
      connection.release();
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: "firebase_uids must be a non-empty array" })
      };
    }

    await connection.query("DELETE FROM users WHERE firebase_uid IN (?)", [firebaseUids]);
    connection.release();
    
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: "User(s) deleted successfully" })
    };
  } catch (error) {
    if (connection) connection.release();
    console.error("Error deleting user:", error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};

