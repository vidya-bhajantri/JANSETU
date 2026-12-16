import crypto from 'crypto';
import bcrypt from 'bcrypt';
import User from '../models/User.js';
import Complaint from '../models/Complaint.js';
import ComplaintHistory from '../models/ComplaintHistory.js';
import AssignmentHistory from '../models/AssignmentHistory.js';
import PenaltyRequest from '../models/PenaltyRequest.js';
import Notification from '../models/Notification.js';

export async function seedInitialData() {
  const envAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const envAdminPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const envAdminName = (process.env.ADMIN_NAME || 'Municipal Commissioner').trim();

  if (envAdminEmail && envAdminPassword) {
    const existingAdmin = await User.findOne({ email: envAdminEmail });
    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(envAdminPassword, 10);
      await User.create({
        name: envAdminName,
        email: envAdminEmail,
        passwordHash,
        phone: '+91-11-23450100',
        address: 'Civic Governance Centre, Municipal Headquarters',
        department: 'Central Administration',
        role: 'admin',
        isActive: true,
      });
      console.log(`[JanSetu Seed] Provisioned administrator from environment (${envAdminEmail})`);
    }
  }

  const complaintCount = await Complaint.countDocuments();
  if (complaintCount > 0) return;

  const ephemeralHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);

  const ensureSampleUser = async (data) => {
    const found = await User.findOne({ email: data.email });
    if (found) return found;
    return User.create({ ...data, passwordHash: ephemeralHash, isActive: true });
  };

  const citizenA = await ensureSampleUser({
    name: 'Ananya Deshmukh',
    email: 'ananya.citizen@jansetu.local',
    phone: '+91-98201-44120',
    address: 'Ward 14, Shivaji Nagar',
    role: 'citizen',
  });

  const citizenB = await ensureSampleUser({
    name: 'Rohan Kulkarni',
    email: 'rohan.citizen@jansetu.local',
    phone: '+91-98201-55219',
    address: 'Sector 7, Indiranagar',
    role: 'citizen',
  });

  const workerWater = await ensureSampleUser({
    name: 'Vikramaditya Rao',
    email: 'vikram.water@jansetu.local',
    phone: '+91-98110-77101',
    address: 'Zone B Utility Depot',
    department: 'Water & Drainage Engineering',
    role: 'worker',
  });

  const workerRoads = await ensureSampleUser({
    name: 'Meera Nair',
    email: 'meera.roads@jansetu.local',
    phone: '+91-98110-77202',
    address: 'Zone A Public Works Depot',
    department: 'Roads & Civil Infrastructure',
    role: 'worker',
  });

  const workerSanitation = await ensureSampleUser({
    name: 'Suresh Verma',
    email: 'suresh.sanitation@jansetu.local',
    phone: '+91-98110-77303',
    address: 'Zone C Civic Yard',
    department: 'Sanitation & Street Lighting',
    role: 'worker',
  });

  const now = new Date();
  const hoursAgo = (h) => new Date(now.getTime() - h * 3600 * 1000);
  const daysAgo = (d) => new Date(now.getTime() - d * 24 * 3600 * 1000);
  const hoursAhead = (h) => new Date(now.getTime() + h * 3600 * 1000);

  const seededComplaints = [
    {
      complaintId: 'JS-2026-1001',
      citizenId: citizenA._id,
      title: 'Main potable water line rupture near Ward 14 bus stop',
      description:
        'A 6-inch municipal supply pipe developed a high-pressure crack early morning, causing continuous water loss and road pooling along the pedestrian crossing.',
      category: 'Water Leakage',
      location: 'Main Market Junction, Ward 14',
      district: 'Central District',
      city: 'Pune',
      priority: 'Urgent',
      status: 'OVERDUE',
      assignedWorker: workerWater._id,
      assignedAt: hoursAgo(42),
      acceptedBy: workerWater._id,
      acceptedAt: hoursAgo(40),
      originalExpectedCompletion: hoursAgo(14),
      expectedCompletion: hoursAgo(14),
      overdueAt: hoursAgo(14),
      overdueDurationMinutes: 14 * 60,
      progressUpdates: [
        {
          description: 'Site isolated and pressure valve shut off. Awaiting 6-inch cast-iron coupler delivery from central stores.',
          images: [],
          updatedBy: workerWater._id,
          timestamp: hoursAgo(26),
        },
      ],
      createdAt: hoursAgo(46),
      updatedAt: hoursAgo(14),
    },
    {
      complaintId: 'JS-2026-1002',
      citizenId: citizenB._id,
      title: 'Deep arterial potholes on Ring Road approach lane',
      description:
        'Three contiguous potholes over 20 cm deep near the east flyover ramp are slowing emergency vehicles and causing two-wheeler skids.',
      category: 'Road Damage',
      location: 'East Flyover Approach, Sector 7',
      district: 'North District',
      city: 'Bengaluru',
      priority: 'High',
      status: 'IN_PROGRESS',
      assignedWorker: workerRoads._id,
      assignedAt: hoursAgo(20),
      acceptedBy: workerRoads._id,
      acceptedAt: hoursAgo(18),
      originalExpectedCompletion: hoursAhead(18),
      expectedCompletion: hoursAhead(18),
      progressUpdates: [
        {
          description: 'Milling crew cleared loose aggregate and placed safety cones. Hot-mix bitumen laying scheduled this evening.',
          images: [],
          updatedBy: workerRoads._id,
          timestamp: hoursAgo(5),
        },
      ],
      createdAt: hoursAgo(26),
      updatedAt: hoursAgo(5),
    },
    {
      complaintId: 'JS-2026-1003',
      citizenId: citizenA._id,
      title: 'Twelve consecutive LED streetlights non-functional on Lake View Road',
      description:
        'Feeder pillar tripping since Tuesday night leaves a 600-meter residential corridor completely unlit after 6:30 PM.',
      category: 'Streetlight Problems',
      location: 'Lake View Road, Block C',
      district: 'Central District',
      city: 'Pune',
      priority: 'High',
      status: 'COMPLETED',
      assignedWorker: workerSanitation._id,
      assignedAt: daysAgo(3),
      acceptedBy: workerSanitation._id,
      acceptedAt: daysAgo(3),
      originalExpectedCompletion: hoursAhead(6),
      expectedCompletion: hoursAhead(6),
      completedAt: hoursAgo(3),
      resolutionReport:
        'Replaced corroded 63A feeder relay and damaged underground armoring joint at Pole #14. All 12 LED luminaires tested at nominal 230V load and verified functional after dusk.',
      createdAt: daysAgo(4),
      updatedAt: hoursAgo(3),
    },
    {
      complaintId: 'JS-2026-1004',
      citizenId: citizenB._id,
      title: 'Blocked stormwater drainage culvert flooding school lane',
      description:
        'Silt accumulation and construction debris have choked the concrete storm grate outside Government High School Gate 2.',
      category: 'Drainage Problems',
      location: 'School Lane, Sector 4',
      district: 'South District',
      city: 'Bengaluru',
      priority: 'Medium',
      status: 'SUBMITTED',
      createdAt: hoursAgo(8),
      updatedAt: hoursAgo(8),
    },
    {
      complaintId: 'JS-2026-1005',
      citizenId: citizenA._id,
      title: 'Missed municipal solid waste collection for four consecutive days',
      description:
        'Community transfer bin near Green Park Circle is overflowing and requires immediate mechanized clearance and sanitization.',
      category: 'Garbage Collection',
      location: 'Green Park Circle, Ward 9',
      district: 'East District',
      city: 'Nagpur',
      priority: 'High',
      status: 'APPROVED',
      createdAt: hoursAgo(16),
      updatedAt: hoursAgo(10),
    },
    {
      complaintId: 'JS-2026-1006',
      citizenId: citizenB._id,
      title: 'Public restroom plumbing and handwash unit out of service',
      description:
        'Community sanitation block near the transit hub has broken flushing valves and no running water in the ladies wing.',
      category: 'Public Sanitation',
      location: 'Central Transit Terminal, Gate 3',
      district: 'West District',
      city: 'Nashik',
      priority: 'Medium',
      status: 'ASSIGNED',
      assignedWorker: workerSanitation._id,
      assignedAt: hoursAgo(6),
      createdAt: hoursAgo(19),
      updatedAt: hoursAgo(6),
    },
    {
      complaintId: 'JS-2026-1007',
      citizenId: citizenA._id,
      title: 'Damaged pedestrian guardrail along Municipal Bridge',
      description:
        'Four steel balustrade panels loosened after a minor vehicle brush, creating a hazard for evening pedestrians.',
      category: 'Public Infrastructure',
      location: 'Nehru River Overbridge, East Span',
      district: 'Central District',
      city: 'Pune',
      priority: 'High',
      status: 'RESOLVED',
      assignedWorker: workerRoads._id,
      assignedAt: daysAgo(18),
      acceptedBy: workerRoads._id,
      acceptedAt: daysAgo(18),
      originalExpectedCompletion: daysAgo(15),
      expectedCompletion: daysAgo(15),
      completedAt: daysAgo(16),
      resolutionReport:
        'Fabricated and anchored 4 galvanized steel railing modules with chemical expansion bolts and applied reflective hazard tape.',
      verifiedAt: daysAgo(15),
      verificationRemarks: 'Field inspection passed. Structural anchorage verified.',
      createdAt: daysAgo(20),
      updatedAt: daysAgo(15),
    },
    {
      complaintId: 'JS-2026-1008',
      citizenId: citizenB._id,
      title: 'Fallen avenue tree branch obstructing ward clinic entrance',
      description:
        'A large neem branch cracked during wind gusts and is blocking ambulance parking at the Ward 11 Primary Health Centre.',
      category: 'Other Civic Issues',
      location: 'Ward 11 Primary Health Centre',
      district: 'North District',
      city: 'Bengaluru',
      priority: 'Medium',
      status: 'RESOLVED',
      assignedWorker: workerSanitation._id,
      assignedAt: daysAgo(38),
      acceptedBy: workerSanitation._id,
      acceptedAt: daysAgo(38),
      originalExpectedCompletion: daysAgo(36),
      expectedCompletion: daysAgo(36),
      completedAt: daysAgo(37),
      resolutionReport:
        'Tree branch safely sectioned and removed by horticulture crew. Ambulance bay cleared and swept.',
      verifiedAt: daysAgo(36),
      verificationRemarks: 'Verified clear access to clinic entrance.',
      createdAt: daysAgo(40),
      updatedAt: daysAgo(36),
    },
  ];

  const inserted = await Complaint.insertMany(seededComplaints);

  const histories = [];
  for (const c of inserted) {
    histories.push({
      complaintId: c._id,
      complaintCode: c.complaintId,
      previousStatus: null,
      newStatus: 'SUBMITTED',
      updatedBy: c.citizenId,
      actorRole: 'citizen',
      remarks: 'Complaint registered by citizen.',
      timestamp: c.createdAt,
    });
    if (c.status !== 'SUBMITTED') {
      histories.push({
        complaintId: c._id,
        complaintCode: c.complaintId,
        previousStatus: 'SUBMITTED',
        newStatus: c.status,
        updatedBy: c.assignedWorker || null,
        actorRole: c.status === 'OVERDUE' ? 'system' : 'admin',
        remarks:
          c.status === 'OVERDUE'
            ? 'Automatic overdue monitor detected missed expected completion deadline.'
            : `Complaint progressed to ${c.status}.`,
        timestamp: c.updatedAt,
      });
    }
  }
  await ComplaintHistory.insertMany(histories);

  const overdueComplaint = inserted.find((c) => c.complaintId === 'JS-2026-1001');
  if (overdueComplaint) {
    await AssignmentHistory.create({
      complaintId: overdueComplaint._id,
      workerId: workerWater._id,
      assignedAt: overdueComplaint.assignedAt,
      acceptedAt: overdueComplaint.acceptedAt,
      deadline: overdueComplaint.expectedCompletion,
      action: 'OVERDUE',
      remarks: 'Deadline exceeded by 14h. Pending accountability review generated.',
      timestamp: overdueComplaint.overdueAt,
    });

    await PenaltyRequest.create({
      complaintId: overdueComplaint._id,
      workerId: workerWater._id,
      triggerDeadline: overdueComplaint.expectedCompletion,
      acceptanceTimestamp: overdueComplaint.acceptedAt,
      originalDeadline: overdueComplaint.originalExpectedCompletion,
      overdueAt: overdueComplaint.overdueAt,
      overdueDurationMinutes: 14 * 60,
      overdueDuration: '14h',
      reason:
        'Main pipeline valve was isolated immediately, however central stores had a stockout on 6-inch cast-iron flange couplers. Emergency procurement requisition #REQ-4418 was filed; parts arrive tomorrow morning.',
      extensionRequested: true,
      requestedNewDeadline: hoursAhead(16),
      proposedFine: 1500,
      approvedFine: 0,
      status: 'EXPLANATION_SUBMITTED',
      auditTrail: [
        {
          action: 'AUTO_CREATED_ON_OVERDUE',
          actorId: null,
          actorRole: 'system',
          notes: 'Automatic overdue monitor opened pending accountability review for JS-2026-1001.',
          timestamp: overdueComplaint.overdueAt,
        },
        {
          action: 'WORKER_EXPLANATION_SUBMITTED',
          actorId: workerWater._id,
          actorRole: 'worker',
          notes: 'Worker submitted material-shortage explanation and requested a 16-hour extension.',
          timestamp: hoursAgo(8),
        },
      ],
    });

    await Notification.create({
      userId: workerWater._id,
      title: 'Overdue Alert: JS-2026-1001',
      message: 'Assignment "Main potable water line rupture near Ward 14 bus stop" exceeded its deadline. Explanation submitted for administrator review.',
      type: 'overdue',
      complaintId: overdueComplaint._id,
      complaintCode: overdueComplaint.complaintId,
    });
  }

  console.log('[JanSetu Seed] Seeded 8 municipal complaints, history records, and accountability review sample');
}
