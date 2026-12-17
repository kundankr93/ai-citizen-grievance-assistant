
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from './pool';

async function seed() {
  const demoPasswordHash = await bcrypt.hash('Demo@12345', 10);

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || null;
  const adminPassword = process.env.ADMIN_PASSWORD || null;

  if (!adminEmail || !adminPassword) {
    throw new Error(
      'ADMIN_EMAIL and ADMIN_PASSWORD are required to seed your personal Admin account.'
    );
  }

  if (adminPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }

  const adminPasswordHash = await bcrypt.hash(adminPassword, 12);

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

  // Prevent the configured Admin email from being used by a demo account.
  if (people.some((person) => person.email === adminEmail)) {
    throw new Error('ADMIN_EMAIL conflicts with a reserved demo account email.');
  }

  // Create or update only the designated personal Admin account.
  await pool.query(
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
      '10000000-0000-4000-8000-000000000001',
      'Kundan Kumar',
      adminEmail,
      adminPasswordHash,
    ],
  );

  // Seed demo officers and citizen.
  for (const person of people) {
    await pool.query(
      `INSERT INTO users
        (id, full_name, email, password_hash, role, department, ward)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (email) DO UPDATE SET
         full_name = EXCLUDED.full_name,
         password_hash = EXCLUDED.password_hash,
         role = EXCLUDED.role,
         department = EXCLUDED.department,
         ward = EXCLUDED.ward`,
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
  }

  const citizenResult = await pool.query(
    'SELECT id FROM users WHERE email = $1',
    ['citizen@civicconnect.demo'],
  );

  if (citizenResult.rowCount !== 1) {
    throw new Error('Demo citizen account could not be found.');
  }

  const citizenId = citizenResult.rows[0].id;

  const examples = [
    {
      ticket: 'CIV-DEMO-1001',
      title: 'Water supply interrupted',
      description: 'Water supply has been unavailable since yesterday morning in our area.',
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
      description: 'A large pothole near the main crossing is causing traffic problems.',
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
      description: 'The streetlight close to the community park has not worked for four nights.',
      category: 'Streetlights',
      department: 'Electrical / Streetlight Department',
      urgency: 'Medium',
      area: 'Shankar Nagar',
      ward: 'Ward 12',
      status: 'RESOLVED',
    },
  ];

  for (const item of examples) {
    const id = randomUUID();

    await pool.query(
      `INSERT INTO complaints
        (id, ticket_id, title, description, summary, category,
         suggested_department, urgency, ai_confidence, ai_mode,
         ai_reasoning, mentioned_location, area, ward, status,
         citizen_id, assigned_department, created_at, updated_at,
         resolved_at, resolution_note)
       VALUES
        ($1,$2,$3,$4,$5,$6,$7,$8,0.72,'DEMO',
         'Seeded example data; not an actual civic report.',
         $9,$10,$11,$12,$13,$7,
         NOW() - INTERVAL '2 days',NOW(),
         CASE WHEN $12='RESOLVED' THEN NOW() ELSE NULL END,
         CASE WHEN $12='RESOLVED'
           THEN 'Demo resolution note: streetlight repair recorded.'
           ELSE NULL END)
       ON CONFLICT (ticket_id) DO NOTHING`,
      [
        id,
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

  console.log('Demo users and sample complaints seeded.');
  console.log('Personal Admin account:', adminEmail);
  console.log('Water Officer: officer.water@civicconnect.demo');
  console.log('Roads Officer: officer.roads@civicconnect.demo');
  console.log('Demo Citizen: citizen@civicconnect.demo');

  await pool.end();
}

seed().catch(async (error: unknown) => {
  console.error(
    'Seeding failed:',
    error instanceof Error ? error.message : error,
  );

  await pool.end();
  process.exit(1);
});
