import { pool } from './db.js'; // Assuming pool is exported from db.js

export const handler = async (event) => {
  const { httpMethod } = event;
  console.log('Event:', event);

  try {
    switch (httpMethod) {
      case 'GET':
        return await getJoinedData();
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
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  }
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'OPTIONS,GET',
  };
}

// ================= GET (JOINED DATA) =================
const getJoinedData = async () => {
  console.log('Fetching All Joined Data');
  try {
    const connection = await pool.getConnection();

    const query = `
      SELECT 
        ud.fullName as name, 
        ud.gender as gender,
        ud.dateOfBirth as dateOfBirth,
        ud.firebase_uid as firebase_uid,
        pra.country_name AS present_country_name,
        pra.state_name AS present_state_name,
        pra.city_name AS present_city_name,
        jp.Job_Type,
        jp.expected_salary,
        jp.teaching_designations,
        jp.teaching_curriculum,
        jp.teaching_subjects,
        jp.teaching_administrative_subjects,
        jp.teaching_coreExpertise,
        jp.teaching_administrative_coreExpertise,
        GROUP_CONCAT(
          CONCAT(
            '{',
              '"education_type":"', IFNULL(ed.education_type, ''), '",',
              '"syllabus":"', IFNULL(ed.syllabus, ''), '",',
              '"schoolName":"', IFNULL(ed.schoolName, ''), '",',
              '"yearOfPassing":"', IFNULL(ed.yearOfPassing, ''), '",',
              '"percentage":"', IFNULL(ed.percentage, ''), '",',
              '"mode":"', IFNULL(ed.mode, ''), '",',
              '"courseStatus":"', IFNULL(ed.courseStatus, ''), '",',
              '"courseName":"', IFNULL(ed.courseName, ''), '",',
              '"collegeName":"', IFNULL(ed.collegeName, ''), '",',
              '"placeOfStudy":"', IFNULL(ed.placeOfStudy, ''), '",',
              '"universityName":"', IFNULL(ed.universityName, ''), '",',
              '"yearOfCompletion":"', IFNULL(ed.yearOfCompletion, ''), '",',
              '"instituteName":"', IFNULL(ed.instituteName, ''), '",',
              '"affiliatedTo":"', IFNULL(ed.affiliatedTo, ''), '",',
              '"courseDuration":"', IFNULL(ed.courseDuration, ''), '",',
              '"specialization":"', IFNULL(ed.specialization, ''), '",',
              '"coreSubjects":"', IFNULL(ed.coreSubjects, ''), '",',
              '"otherSubjects":"', IFNULL(ed.otherSubjects, ''), '",',
              '"created_at":"', IFNULL(ed.created_at, ''), '",',
              '"updated_at":"', IFNULL(ed.updated_at, ''), '"',
            '}'
          )
          SEPARATOR ','
        ) AS education_details_json,
        we.total_experience_years,
        we.total_experience_months,
        we.teaching_experience_years,
        we.teaching_experience_months
      FROM UserDetails ud
      LEFT JOIN present_address pra ON ud.firebase_uid = pra.firebase_uid 
      LEFT JOIN job_preferences jp ON ud.firebase_uid = jp.firebase_uid
      LEFT JOIN education_details ed ON ud.firebase_uid = ed.firebase_uid
      LEFT JOIN workExperience we ON ud.firebase_uid = we.firebase_uid
      GROUP BY ud.firebase_uid
    `;

    const [results] = await connection.query(query);
    connection.release();

    console.log(`Successfully fetched ${results.length} candidate records`);
        
    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify(results),
    };
  } catch (error) {
    console.error('Error fetching joined data:', error);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  }
};
