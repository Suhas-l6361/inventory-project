import { pool } from './db.js';

// -------- Firebase Admin Setup -----------
import admin from "firebase-admin";
import { getApps } from "firebase-admin/app";
import dotenv from "dotenv";
dotenv.config();

if (getApps().length === 0) {
  try {
    const saBase64 = process.env.FIREBASE_SA_JSON;
    if (!saBase64) throw new Error("FIREBASE_SA_JSON not set");
    const serviceAccount = JSON.parse(
      Buffer.from(saBase64, "base64").toString("utf-8")
    );
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    console.log("✅ Firebase Admin initialized");
  } catch (err) {
    console.error("❌ Firebase Admin init failed:", err);
  }
}

const updateFirebaseUser = async ({ firebase_uid, email, contact_person_email }) => {
  try {
    if (!firebase_uid) return;
    const newEmail = contact_person_email && contact_person_email.trim()
      ? contact_person_email.trim()
      : (email && email.trim() ? email.trim() : null);

    if (newEmail) {
      await admin.auth().updateUser(firebase_uid, { email: newEmail });
      console.log("🔄 Firebase user 'email' updated:", firebase_uid, newEmail);
    }
  } catch (err) {
    console.error("⚠️ Firebase updateUser error:", err?.message || err);
  }
};

export const handler = async (event) => {
  const { httpMethod, body, queryStringParameters } = event;
  console.log('Event:', event);

  try {
    switch (httpMethod) {
      case 'GET':
        return await getOrganisation(event);
      case 'POST':
        return await upsertOrganisation(body);
      case 'PUT':
        return await updateOrganisation(body);
      case 'DELETE':
        return await deleteOrganisation(body);
      default:
        return {
          statusCode: 405,
          headers: corsHeaders(),
          body: JSON.stringify({ message: 'Method Not Allowed' }),
        };
    }
  } catch (error) {
    console.error('Error handling request:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  }
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  };
}

// =============== GET ==================
const getOrganisation = async (event) => {
  let connection;
  try {
    connection = await pool.getConnection();
    const { id, firebase_uid } = event.queryStringParameters || {};
    let query, params = [];
    if (id) {
      query = 'SELECT * FROM organisation WHERE id = ?';
      params.push(id);
    } else if (firebase_uid) {
      query = 'SELECT * FROM organisation WHERE firebase_uid = ?';
      params.push(firebase_uid);
    } else {
      query = 'SELECT * FROM organisation';
      params = [];
    }
    const [results] = await connection.query(query, params);

    if (!results || results.length === 0) {
      return {
        statusCode: 200,
        headers: corsHeaders(),
        body: JSON.stringify([]),
      };
    }

    // Remove blank rows (all values null/undefined/'')
    const notBlank = results.filter(
      row => Object.values(row).some(v => v !== null && v !== undefined && v !== '')
    );
    if (!notBlank.length) {
      return {
        statusCode: 200,
        headers: corsHeaders(),
        body: JSON.stringify([]),
      };
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify(notBlank),
    };
  } catch (error) {
    console.error('Error fetching organisation:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// =============== POST (UPSERT) ==================
const upsertOrganisation = async (requestBody) => {
  let connection;
  try {
    connection = await pool.getConnection();
    const org = typeof requestBody === "string" ? JSON.parse(requestBody) : requestBody;

    // Use snake_case for all backend fields
    const fields = getAllOrganisationFields(org);

    if (fields.length !== 43) { // Change to 42 if you REMOVE isBlocked from your DB/fields
      throw new Error(`Field count mismatch: got ${fields.length}, expected 43. Data: ${JSON.stringify(fields)}`);
    }

    const sql = `
      INSERT INTO organisation (
        firebase_uid, type, name, website_url, institution_photos, video_url,
        pan_number, pan_name, gstin, address, country, state, city, pincode,
        contact_person_name, contact_person_gender, contact_person_designation, contact_person_other_designation,
        contact_person_phone1, contact_person_phone2, contact_person_email,
        is_owner, reporting_authority_name, reporting_authority_gender, reporting_authority_designation,
        reporting_authority_other_designation, phone1, phone2, email,
        parent_address, parent_country, parent_state, parent_city, parent_pincode,
        facebook, twitter, linkedin, instagram, is_google_account,
        is_email_verified, is_phone1_verified, is_phone2_verified, isBlocked
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        type=VALUES(type),
        name=VALUES(name),
        website_url=VALUES(website_url),
        institution_photos=VALUES(institution_photos),
        video_url=VALUES(video_url),
        pan_number=VALUES(pan_number),
        pan_name=VALUES(pan_name),
        gstin=VALUES(gstin),
        address=VALUES(address),
        country=VALUES(country),
        state=VALUES(state),
        city=VALUES(city),
        pincode=VALUES(pincode),
        contact_person_name=VALUES(contact_person_name),
        contact_person_gender=VALUES(contact_person_gender),
        contact_person_designation=VALUES(contact_person_designation),
        contact_person_other_designation=VALUES(contact_person_other_designation),
        contact_person_phone1=VALUES(contact_person_phone1),
        contact_person_phone2=VALUES(contact_person_phone2),
        contact_person_email=VALUES(contact_person_email),
        is_owner=VALUES(is_owner),
        reporting_authority_name=VALUES(reporting_authority_name),
        reporting_authority_gender=VALUES(reporting_authority_gender),
        reporting_authority_designation=VALUES(reporting_authority_designation),
        reporting_authority_other_designation=VALUES(reporting_authority_other_designation),
        phone1=VALUES(phone1),
        phone2=VALUES(phone2),
        email=VALUES(email),
        parent_address=VALUES(parent_address),
        parent_country=VALUES(parent_country),
        parent_state=VALUES(parent_state),
        parent_city=VALUES(parent_city),
        parent_pincode=VALUES(parent_pincode),
        facebook=VALUES(facebook),
        twitter=VALUES(twitter),
        linkedin=VALUES(linkedin),
        instagram=VALUES(instagram),
        is_google_account=VALUES(is_google_account),
        is_email_verified=VALUES(is_email_verified),
        is_phone1_verified=VALUES(is_phone1_verified),
        is_phone2_verified=VALUES(is_phone2_verified),
        isBlocked=VALUES(isBlocked)
    `;

    await connection.query(sql, fields);

    // Update email in Firebase (contact_person_email has priority)
    if (org.firebase_uid && (org.email || org.contact_person_email)) {
      await updateFirebaseUser({
        firebase_uid: org.firebase_uid,
        email: org.email,
        contact_person_email: org.contact_person_email
      });
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Organisation upserted successfully' }),
    };
  } catch (error) {
    console.error('Error upserting organisation:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// =============== PUT (partial update supported) ==================
const updateOrganisation = async (requestBody) => {
  let connection;
  try {
    connection = await pool.getConnection();
    const org = typeof requestBody === "string" ? JSON.parse(requestBody) : requestBody;

    if (!org.firebase_uid) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'Missing firebase_uid' }),
      };
    }

    // If only isBlocked is updated
    if (Object.keys(org).length === 2 && org.isBlocked !== undefined) {
      await connection.query(
        'UPDATE organisation SET isBlocked = ? WHERE firebase_uid = ?',
        [org.isBlocked, org.firebase_uid]
      );
      return {
        statusCode: 200,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'isBlocked updated successfully' }),
      };
    }

    // Partial update: Build SET clause for only provided fields (except firebase_uid)
    const updateFields = Object.keys(org).filter(key => key !== "firebase_uid");
    if (updateFields.length === 0) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ message: 'No fields to update.' }),
      };
    }

    // --- MAIN FIX: Stringify array/object fields for SQL ---
    const jsonFields = [
      "contact_person_designation",
      "institution_photos",
      "reporting_authority_designation"
    ];
    const boolFields = [
      "is_google_account",
      "is_email_verified",
      "is_phone1_verified",
      "is_phone2_verified",
      "isBlocked"
    ];

    let values = [];
    let setSqlArr = [];
    for (const field of updateFields) {
      let value = org[field];
      if (jsonFields.includes(field)) {
        value = toJsonStringOrNull(value);
      }
      if (boolFields.includes(field)) {
        value = toBool(value);
      }
      setSqlArr.push(`\`${field}\` = ?`);
      values.push(value);
    }
    values.push(org.firebase_uid);

    const setSql = setSqlArr.join(", ");
    const sql = `UPDATE organisation SET ${setSql} WHERE firebase_uid = ?`;

    await connection.query(sql, values);

    // Update Firebase email if updated in this request
    if (
      org.firebase_uid &&
      (updateFields.includes("contact_person_email") || updateFields.includes("email"))
    ) {
      await updateFirebaseUser({
        firebase_uid: org.firebase_uid,
        email: org.email,
        contact_person_email: org.contact_person_email
      });
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Organisation updated successfully' }),
    };
  } catch (error) {
    console.error('Error updating organisation:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// =============== DELETE (by firebase_uid or array of id) =======================
const deleteOrganisation = async (requestBody) => {
  let connection;
  try {
    connection = await pool.getConnection();
    const parsed = typeof requestBody === "string" ? JSON.parse(requestBody) : requestBody;

    // Support single firebase_uid or array of ids
    if (parsed.firebase_uid) {
      await connection.query('DELETE FROM organisation WHERE firebase_uid = ?', [parsed.firebase_uid]);
    } else if (Array.isArray(parsed) && parsed.length) {
      await connection.query('DELETE FROM organisation WHERE id IN (?)', [parsed]);
    } else {
      throw new Error('Request must include firebase_uid or array of ids');
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Organisation(s) deleted successfully' }),
    };
  } catch (error) {
    console.error('Error deleting organisation:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({
        message: 'Internal Server Error',
        error: error.message
      }),
    };
  } finally {
    if (connection) connection.release();
  }
};

// =============== Helper for upsert (all fields in order) ===================
function getAllOrganisationFields(org) {
  return [
    org.firebase_uid,
    org.type,
    org.name ?? null,
    org.website_url ?? null,
    toJsonStringOrNull(org.institution_photos),
    org.video_url ?? null,
    org.pan_number ?? null,
    org.pan_name ?? null,
    org.gstin ?? null,
    org.address ?? null,
    org.country ?? null,
    org.state ?? null,
    org.city ?? null,
    org.pincode ?? null,
    org.contact_person_name ?? null,
    org.contact_person_gender ?? null,
    toJsonStringOrNull(org.contact_person_designation),
    org.contact_person_other_designation ?? null,
    org.contact_person_phone1 ?? null,
    org.contact_person_phone2 ?? null,
    org.contact_person_email ?? null,
    org.is_owner ?? null,
    org.reporting_authority_name ?? null,
    org.reporting_authority_gender ?? null,
    toJsonStringOrNull(org.reporting_authority_designation),
    org.reporting_authority_other_designation ?? null,
    org.phone1 ?? null,
    org.phone2 ?? null,
    org.email ?? null,
    org.parent_address ?? null,
    org.parent_country ?? null,
    org.parent_state ?? null,
    org.parent_city ?? null,
    org.parent_pincode ?? null,
    org.facebook ?? null,
    org.twitter ?? null,
    org.linkedin ?? null,
    org.instagram ?? null,
    toBool(org.is_google_account),
    toBool(org.is_email_verified),
    toBool(org.is_phone1_verified),
    toBool(org.is_phone2_verified),
    isBlocked(org.isBlocked) // Remove this line and in query if you don't want isBlocked
  ];
}
function toBool(val) {
  if (val === true || val === 1 || val === "1" || val === "true") return 1;
  return 0;
}
function toJsonStringOrNull(val) {
  if (val == null) return null;
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val);
  } catch {
    return null;
  }
}
function isBlocked(val) {
  return val === 1 || val === "1" || val === true || val === "true" ? 1 : 0;
}
