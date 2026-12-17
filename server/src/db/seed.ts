
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from './pool';

async function seed() {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;

  // A personal Admin account is mandatory.
  if (!adminEmail || !adminPassword) {
    throw new Error(
      'ADMIN_EMAIL and ADMIN_PASSWORD must both be configured.',
    );
  }

  if (adminPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }

  if (adminEmail === 'admin@civicconnect.demo') {
    throw new Error(
      'Use your personal Admin email, not admin@civicconnect.demo.',
    );
  }

  const demoPasswordHash = await bcrypt.hash('Demo@12345', 10);
  const adminPasswordHash = await bcrypt.hash(adminPassword, 10);

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Ensure that no other account retains the Admin role.
    // Existing accounts are preserved, but their role is changed to citizen.
    await client.query(
      `UPDATE users
       SET role = 'citizen',
           department = NULL
       WHERE role = 'admin'
         AND lower(email) <> $1`,
      [adminEmail],
    );

    // Demo accounts: no public/demo Admin account is created.
    const people = [
      {
        id: '10000000-0000-4000-8000-000000000002',
        fullName: 'Water Department Officer',
        email: 'officer.water@civicconnect.demo',
        role: 'officer',
        department: 'Water Department',
        ward: null,
      },
      {
        id: '10000000-0000-4000-8000-000000000003',
        fullName: 'Demo Citizen',
        email: 'citizen@civicconnect.demo',
        role: 'citizen',
        department: null,
        ward: 'Ward 12',
      },
      {
        id: '10000000-0000-4000-8000-000000000004',
        fullName: 'Roads Department Officer',
        email: 'officer.roads@civicconnect.demo',
        role: 'officer',
        department: 'Roads Department',
        ward: null,
      },
    ];

    // Store the actual IDs returned by PostgreSQL.
    // This also works when these demo accounts already exist.
    const userIds = new Map<string, string>();

    for (const person of people) {
      const result = await client.query(
        `INSERT INTO users
          (id, full_name, email, password_hash, role, department, ward)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (email) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           password_hash = EXCLUDED.password_hash,
           role = EXCLUDED.role,
           department = EXCLUDED.department,
           ward = EXCLUDED.ward
         RETURNING id`,
        [
          person.id,
          person.fullName,
          person.email,
          demoPasswordHash,
          person.role,
          person.department,
          person.ward,
        ],
      );

      userIds.set(person.email, result.rows[0].id);
    }

    // Create or update your personal Admin account.
    // randomUUID avoids collisions with existing demo-user IDs.
    await client.query(
      `INSERT INTO users
        (id, full_name, email, password_hash, role, department, ward)
       VALUES ($1, $2, $3, $4, 'admin', NULL, NULL)
       ON CONFLICT (email) DO UPDATE SET
         full_name = EXCLUDED.full_name,
         password_hash = EXCLUDED.password_hash,
         role = 'admin',
         department = NULL,
         ward = NULL`,
      [
        randomUUID(),
        'Kundan Kumar',
        adminEmail,
        adminPasswordHash,
      ],
    );

    const citizenId = userIds.get('citizen@civicconnect.demo');

    if (!citizenId) {
      throw new Error('Could not find the seeded demo citizen.');
    }

    // Sample complaints.
    const examples = [
      {
        ticket: 'CIV-DEMO-1001',
        title: 'Water supply interrupted',
        description:
          'Water supply has been unavailable since yesterday morning in our area.',
        category: 'Water Supply',
        department: 'Water Department',
        urgency: 'High',
        area: 'Shankar Nagar',
        ward: 'Ward 12',
        status: 'IN_PROGRESS',
      },
      {
        ticket: 'CIV-DEMO-1002',
        title: 'Pothole near the main crossing',
        description:
          'A large pothole near the main crossing is causing traffic problems.',
        category: 'Roads and Potholes',
        department: 'Roads Department',
        urgency: 'Medium',
        area: 'Telibandha',
        ward: 'Ward 8',
        status: 'SUBMITTED',
      },
      {
        ticket: 'CIV-DEMO-1003',
        title: 'Streetlight not working',
        description:
          'The streetlight close to the community park has not worked for four nights.',
        category: 'Streetlights',
        department: 'Electrical / Streetlight Department',
        urgency: 'Medium',
        area: 'Shankar Nagar',
        ward: 'Ward 12',
        status: 'RESOLVED',
      },
    ];

    for (const item of examples) {
      await client.query(
        `INSERT INTO complaints
          (id, ticket_id, title, description, summary, category,
           suggested_department, urgency, ai_confidence, ai_mode,
           ai_reasoning, mentioned_location, area, ward, status,
           citizen_id, assigned_department, created_at, updated_at,
           resolved_at, resolution_note)
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8, 0.72, 'DEMO',
           'Seeded example data; not an actual civic report.',
           $9, $10, $11, $12, $13, $7,
           NOW() - INTERVAL '2 days', NOW(),
           CASE WHEN $12 = 'RESOLVED' THEN NOW() ELSE NULL END,
           CASE WHEN $12 = 'RESOLVED'
             THEN 'Demo resolution note: streetlight repair recorded.'
             ELSE NULL
           END)
         ON CONFLICT (ticket_id) DO NOTHING`,
        [
          randomUUID(),
          item.ticket,
          item.title,
          item.description,
          item.description,
          item.category,
          item.department,
          item.urgency,
          item.area,
          item.area,
          item.ward,
          item.status,
          citizenId,
        ],
      );
    }

    await client.query('COMMIT');

    console.log('CivicConnect seed completed successfully.');
    console.log('Configured Admin:', adminEmail);
    console.log('Water Officer: officer.water@civicconnect.demo');
    console.log('Roads Officer: officer.roads@civicconnect.demo');
    console.log('Demo Citizen: citizen@civicconnect.demo');
    console.log('Three sample complaints processed.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((error: unknown) => {
  console.error(
    'Seeding failed:',
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
