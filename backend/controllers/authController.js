import bcrypt from 'bcrypt';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { signToken, setAuthCookie, clearAuthCookie } from '../middleware/authMiddleware.js';

function cleanStr(val, maxLen = 250) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export async function getBootstrapStatus(_req, res, next) {
  try {
    const adminCount = await User.countDocuments({ role: 'admin' });
    const envAdminConfigured = Boolean((process.env.ADMIN_PASSWORD || '').trim());
    res.json({
      success: true,
      needsAdminSetup: adminCount === 0 && !envAdminConfigured,
    });
  } catch (err) {
    next(err);
  }
}

export async function bootstrapAdmin(req, res, next) {
  try {
    const envAdminConfigured = Boolean((process.env.ADMIN_PASSWORD || '').trim());
    if (envAdminConfigured) {
      return res.status(403).json({
        success: false,
        message: 'Administrator credentials are already managed via environment configuration.',
      });
    }

    const existingAdminCount = await User.countDocuments({ role: 'admin' });
    if (existingAdminCount > 0) {
      return res.status(403).json({
        success: false,
        message: 'Initial administrator setup has already been completed.',
      });
    }

    const name = cleanStr(req.body.name, 100);
    const email = cleanStr(req.body.email, 160).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const phone = cleanStr(req.body.phone, 20);

    if (name.length < 2) {
      return res.status(400).json({ success: false, message: 'Administrator name must be at least 2 characters.' });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Administrator password must be at least 8 characters.' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    if ((await User.countDocuments({ role: 'admin' })) > 0) {
      return res.status(403).json({
        success: false,
        message: 'Initial administrator setup has already been completed.',
      });
    }

    const admin = await User.create({
      name,
      email,
      passwordHash,
      phone: phone || '+91-11-23450100',
      address: 'Civic Governance Centre',
      department: 'Central Administration',
      role: 'admin',
      isActive: true,
    });

    const token = signToken(admin);
    setAuthCookie(req, res, token);

    return res.status(201).json({
      success: true,
      message: 'Administrator account initialized successfully.',
      token,
      user: admin.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function registerCitizen(req, res, next) {
  try {
    const name = cleanStr(req.body.name, 100);
    const email = cleanStr(req.body.email, 160).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const phone = cleanStr(req.body.phone, 20);
    const address = cleanStr(req.body.address, 250);

    if (name.length < 2) {
      return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters.' });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return res.status(409).json({ success: false, message: 'An account with this email is already registered.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      passwordHash,
      phone,
      address,
      role: 'citizen',
      isActive: true,
    });

    const token = signToken(user);
    setAuthCookie(req, res, token);

    return res.status(201).json({
      success: true,
      message: 'Citizen account created successfully.',
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const email = cleanStr(req.body.email, 160).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact municipal administration.',
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const token = signToken(user);
    setAuthCookie(req, res, token);

    return res.json({
      success: true,
      message: 'Signed in successfully.',
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res) {
  clearAuthCookie(req, res);
  res.json({ success: true, message: 'Logged out successfully.' });
}

export async function getMe(req, res, next) {
  try {
    const unreadNotifications = await Notification.countDocuments({
      userId: req.user._id,
      isRead: false,
    });

    res.json({
      success: true,
      user: req.user.toSafeJSON(),
      unreadNotifications,
    });
  } catch (err) {
    next(err);
  }
}
