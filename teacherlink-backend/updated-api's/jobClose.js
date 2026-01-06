import { pool } from "./db.js";

// Helper: Ensure value is an array.
const ensureArray = (val) => {
  if (Array.isArray(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return val.split(",").map(item => item.trim()).filter(item => item);
    }
  }
  return [];
};

// Helper: Convert date from dd/mm/yyyy to yyyy-mm-dd.
const convertDate = (dateStr) => {
  if (!dateStr) return null;
  if (dateStr.includes("-")) return dateStr;
  const parts = dateStr.split("/");
  if (parts.length === 3) {
    const dd = parts[0].padStart(2, "0");
    const mm = parts[1].padStart(2, "0");
    const yyyy = parts[2];
    return `${yyyy}-${mm}-${dd}`;
  }
  return dateStr;
};

// Helper: Parse number or return null if empty/invalid
const parseNum = (val) => {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
};

export const handler = async (event) => {
  const { httpMethod, body } = event;
  console.log("Event:", event);
  
  // Handle OPTIONS request for CORS preflight
  if (httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "CORS OK" })
    };
  }
  
  try {
    switch (httpMethod) {
      case "GET":
        return await getJobSave(event);
      case "POST":
        return await createJobSave(body);
      case "PUT":
        return await updateJobSave(body);
      case "DELETE":
        return await deleteJobSave(body);
      default:
        return {
          statusCode: 405,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
          },
          body: JSON.stringify({ message: "Method Not Allowed" })
        };
    }
  } catch (error) {
    console.error("Error handling request:", error);
    return {
      statusCode: 500,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};

/** CREATE (POST) */
const createJobSave = async (body) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let jobSaves = JSON.parse(body);
    if (!Array.isArray(jobSaves)) jobSaves = [jobSaves];

    // 72 fields/columns
    const columns = `
      firebase_uid,
      device_token,
      job_title,
      job_type,
      no_of_opening,
      job_description,
      joining_date,
      min_salary,
      max_salary,
      qualification,
      core_subjects,
      optional_subject,

      total_experience_min_years,
      total_experience_min_months,
      total_experience_max_years,
      total_experience_max_months,

      teaching_experience_min_years,
      teaching_experience_min_months,
      teaching_experience_max_years,
      teaching_experience_max_months,

      education_teaching_full_min_years,
      education_teaching_full_min_months,
      education_teaching_full_max_years,
      education_teaching_full_max_months,

      education_teaching_part_min_years,
      education_teaching_part_min_months,
      education_teaching_part_max_years,
      education_teaching_part_max_months,

      education_admin_full_min_years,
      education_admin_full_min_months,
      education_admin_full_max_years,
      education_admin_full_max_months,

      education_admin_part_min_years,
      education_admin_part_min_months,
      education_admin_part_max_years,
      education_admin_part_max_months,

      non_education_full_min_years,
      non_education_full_min_months,
      non_education_full_max_years,
      non_education_full_max_months,

      non_education_part_min_years,
      non_education_part_min_months,
      non_education_part_max_years,
      non_education_part_max_months,

      designations,
      designated_grades,
      curriculum,
      subjects,
      core_expertise,
      job_shifts,
      job_process,
      job_sub_process,
      selection_process,
      tution_types,

      country,
      state_ut,
      city,
      domicile_country,
      domicile_state_ut,

      gender,
      minimum_age,
      maximum_age,
      knowledge_of_acc_process,
      notice_period,
      job_search_status,

      language_speak,
      language_read,
      language_write,
      computer_skills,

      location,
      latitude,
      longitude
    `.replace(/\s+/g, " ");

    const placeholders = Array(72).fill("?").join(",");
    const insertSQL = `INSERT INTO job_save (${columns}) VALUES (${placeholders})`;
    console.log("Insert SQL (createJobSave):", insertSQL);

    for (const p of jobSaves) {
      const values = [
        p.firebase_uid || null,
        p.device_token || null,
        p.job_title || "",
        p.job_type || "",
        parseNum(p.no_of_opening),
        p.job_description || "",
        p.joining_date ? convertDate(p.joining_date) : null,
        parseNum(p.min_salary),
        parseNum(p.max_salary),

        p.qualification ? JSON.stringify(p.qualification) : null,
        JSON.stringify(ensureArray(p.core_subjects)),
        p.optional_subject ? JSON.stringify(p.optional_subject) : null,

        parseNum(p.total_experience_min_years),
        parseNum(p.total_experience_min_months),
        parseNum(p.total_experience_max_years),
        parseNum(p.total_experience_max_months),

        parseNum(p.teaching_experience_min_years),
        parseNum(p.teaching_experience_min_months),
        parseNum(p.teaching_experience_max_years),
        parseNum(p.teaching_experience_max_months),

        parseNum(p.education_teaching_full_min_years),
        parseNum(p.education_teaching_full_min_months),
        parseNum(p.education_teaching_full_max_years),
        parseNum(p.education_teaching_full_max_months),

        parseNum(p.education_teaching_part_min_years),
        parseNum(p.education_teaching_part_min_months),
        parseNum(p.education_teaching_part_max_years),
        parseNum(p.education_teaching_part_max_months),

        parseNum(p.education_admin_full_min_years),
        parseNum(p.education_admin_full_min_months),
        parseNum(p.education_admin_full_max_years),
        parseNum(p.education_admin_full_max_months),

        parseNum(p.education_admin_part_min_years),
        parseNum(p.education_admin_part_min_months),
        parseNum(p.education_admin_part_max_years),
        parseNum(p.education_admin_part_max_months),

        parseNum(p.non_education_full_min_years),
        parseNum(p.non_education_full_min_months),
        parseNum(p.non_education_full_max_years),
        parseNum(p.non_education_full_max_months),

        parseNum(p.non_education_part_min_years),
        parseNum(p.non_education_part_min_months),
        parseNum(p.non_education_part_max_years),
        parseNum(p.non_education_part_max_months),

        JSON.stringify(ensureArray(p.designations).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.designated_grades).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.curriculum).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.subjects).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.core_expertise).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.job_shifts).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.job_process).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.job_sub_process).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.selection_process).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.tution_types).map(item => item.value || item)),

        p.country || "",
        p.state_ut || "",
        p.city || "",
        p.domicile_country || "",
        p.domicile_state_ut || "",

        p.gender || "",
        parseNum(p.minimum_age),
        parseNum(p.maximum_age),
        p.knowledge_of_acc_process || "",
        p.notice_period || "",
        p.job_search_status || "",

        JSON.stringify(ensureArray(p.language_speak).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.language_read).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.language_write).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.computer_skills).map(item => item.value || item)),

        p.location || "",
        parseNum(p.latitude),
        parseNum(p.longitude)
      ];

      console.log("Values array:", values);
      await connection.query(insertSQL, values);
    }

    await connection.commit();
    connection.release();
    return {
      statusCode: 201,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Job saved successfully" })
    };
  } catch (error) {
    await connection.rollback();
    connection.release();
    console.error("Error saving job:", error);
    return {
      statusCode: 500,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};

/** READ (GET) */
const getJobSave = async (event) => {
  const connection = await pool.getConnection();
  try {
    const firebase_uid = event?.queryStringParameters?.firebase_uid;
    const id = event?.queryStringParameters?.id;
    const admin = event?.queryStringParameters?.admin;

    let sql;
    let params;

    // Admin can fetch all job saves
    if (admin === 'true' || admin === '1') {
      if (id) {
        sql = "SELECT * FROM job_save WHERE id = ?";
        params = [id];
      } else {
        sql = "SELECT * FROM job_save ORDER BY created_at DESC";
        params = [];
      }
    } else {
      // Regular user fetch - requires firebase_uid
      if (!firebase_uid) {
        connection.release();
        return {
          statusCode: 400,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
          },
          body: JSON.stringify({ message: "firebase_uid parameter is required" })
        };
      }

      if (id) {
        sql = "SELECT * FROM job_save WHERE id = ? AND firebase_uid = ?";
        params = [id, firebase_uid];
      } else {
        sql = "SELECT * FROM job_save WHERE firebase_uid = ? ORDER BY created_at DESC";
        params = [firebase_uid];
      }
    }

    const [results] = await connection.query(sql, params);
    connection.release();
    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify(results)
    };
  } catch (error) {
    if (connection) connection.release();
    console.error("Error fetching job save:", error);
    console.error("Error stack:", error.stack);
    return {
      statusCode: 500,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};

/** UPDATE (PUT) */
const updateJobSave = async (body) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let jobSaves = JSON.parse(body);
    if (!Array.isArray(jobSaves)) jobSaves = [jobSaves];

    const columns = `
      firebase_uid = ?,
      device_token = ?,
      job_title = ?,
      job_type = ?,
      no_of_opening = ?,
      job_description = ?,
      joining_date = ?,
      min_salary = ?,
      max_salary = ?,
      qualification = ?,
      core_subjects = ?,
      optional_subject = ?,

      total_experience_min_years = ?,
      total_experience_min_months = ?,
      total_experience_max_years = ?,
      total_experience_max_months = ?,

      teaching_experience_min_years = ?,
      teaching_experience_min_months = ?,
      teaching_experience_max_years = ?,
      teaching_experience_max_months = ?,

      education_teaching_full_min_years = ?,
      education_teaching_full_min_months = ?,
      education_teaching_full_max_years = ?,
      education_teaching_full_max_months = ?,

      education_teaching_part_min_years = ?,
      education_teaching_part_min_months = ?,
      education_teaching_part_max_years = ?,
      education_teaching_part_max_months = ?,

      education_admin_full_min_years = ?,
      education_admin_full_min_months = ?,
      education_admin_full_max_years = ?,
      education_admin_full_max_months = ?,

      education_admin_part_min_years = ?,
      education_admin_part_min_months = ?,
      education_admin_part_max_years = ?,
      education_admin_part_max_months = ?,

      non_education_full_min_years = ?,
      non_education_full_min_months = ?,
      non_education_full_max_years = ?,
      non_education_full_max_months = ?,

      non_education_part_min_years = ?,
      non_education_part_min_months = ?,
      non_education_part_max_years = ?,
      non_education_part_max_months = ?,

      designations = ?,
      designated_grades = ?,
      curriculum = ?,
      subjects = ?,
      core_expertise = ?,
      job_shifts = ?,
      job_process = ?,
      job_sub_process = ?,
      selection_process = ?,
      tution_types = ?,

      country = ?,
      state_ut = ?,
      city = ?,
      domicile_country = ?,
      domicile_state_ut = ?,

      gender = ?,
      minimum_age = ?,
      maximum_age = ?,
      knowledge_of_acc_process = ?,
      notice_period = ?,
      job_search_status = ?,

      language_speak = ?,
      language_read = ?,
      language_write = ?,
      computer_skills = ?,

      location = ?,
      latitude = ?,
      longitude = ?
    `.replace(/\s+/g, " ");

    const updateSQL = `UPDATE job_save SET ${columns} WHERE id = ?`;
    console.log("Update SQL (updateJobSave):", updateSQL);

    for (const p of jobSaves) {
      if (!p.id) {
        console.error("Skipping update: missing p.id", p);
        continue;
      }
      const values = [
        p.firebase_uid || null,
        p.device_token || null,
        p.job_title || "",
        p.job_type || "",
        parseNum(p.no_of_opening),
        p.job_description || "",
        p.joining_date ? convertDate(p.joining_date) : null,
        parseNum(p.min_salary),
        parseNum(p.max_salary),

        p.qualification ? JSON.stringify(p.qualification) : null,
        JSON.stringify(ensureArray(p.core_subjects)),
        p.optional_subject ? JSON.stringify(p.optional_subject) : null,

        parseNum(p.total_experience_min_years),
        parseNum(p.total_experience_min_months),
        parseNum(p.total_experience_max_years),
        parseNum(p.total_experience_max_months),

        parseNum(p.teaching_experience_min_years),
        parseNum(p.teaching_experience_min_months),
        parseNum(p.teaching_experience_max_years),
        parseNum(p.teaching_experience_max_months),

        parseNum(p.education_teaching_full_min_years),
        parseNum(p.education_teaching_full_min_months),
        parseNum(p.education_teaching_full_max_years),
        parseNum(p.education_teaching_full_max_months),

        parseNum(p.education_teaching_part_min_years),
        parseNum(p.education_teaching_part_min_months),
        parseNum(p.education_teaching_part_max_years),
        parseNum(p.education_teaching_part_max_months),

        parseNum(p.education_admin_full_min_years),
        parseNum(p.education_admin_full_min_months),
        parseNum(p.education_admin_full_max_years),
        parseNum(p.education_admin_full_max_months),

        parseNum(p.education_admin_part_min_years),
        parseNum(p.education_admin_part_min_months),
        parseNum(p.education_admin_part_max_years),
        parseNum(p.education_admin_part_max_months),

        parseNum(p.non_education_full_min_years),
        parseNum(p.non_education_full_min_months),
        parseNum(p.non_education_full_max_years),
        parseNum(p.non_education_full_max_months),

        parseNum(p.non_education_part_min_years),
        parseNum(p.non_education_part_min_months),
        parseNum(p.non_education_part_max_years),
        parseNum(p.non_education_part_max_months),

        JSON.stringify(ensureArray(p.designations).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.designated_grades).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.curriculum).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.subjects).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.core_expertise).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.job_shifts).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.job_process).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.job_sub_process).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.selection_process).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.tution_types).map(item => item.value || item)),

        p.country || "",
        p.state_ut || "",
        p.city || "",
        p.domicile_country || "",
        p.domicile_state_ut || "",

        p.gender || "",
        parseNum(p.minimum_age),
        parseNum(p.maximum_age),
        p.knowledge_of_acc_process || "",
        p.notice_period || "",
        p.job_search_status || "",

        JSON.stringify(ensureArray(p.language_speak).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.language_read).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.language_write).map(item => item.value || item)),
        JSON.stringify(ensureArray(p.computer_skills).map(item => item.value || item)),

        p.location || "",
        parseNum(p.latitude),
        parseNum(p.longitude),
        p.id
      ];

      console.log("Values array:", values);
      await connection.query(updateSQL, values);
    }

    await connection.commit();
    connection.release();
    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Job save updated successfully" })
    };
  } catch (error) {
    await connection.rollback();
    connection.release();
    console.error("Error updating job save:", error);
    return {
      statusCode: 500,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};

/** DELETE (DELETE) */
const deleteJobSave = async (body) => {
  const connection = await pool.getConnection();
  try {
    const ids = JSON.parse(body);
    await connection.query(`DELETE FROM job_save WHERE id IN (?)`, [ids]);
    connection.release();
    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Job save deleted successfully" })
    };
  } catch (error) {
    connection.release();
    console.error("Error deleting job save:", error);
    return {
      statusCode: 500,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET,PUT,DELETE"
      },
      body: JSON.stringify({ message: "Internal Server Error", error: error.message })
    };
  }
};
