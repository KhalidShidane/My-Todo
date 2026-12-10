import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { getConfig } from '../src/config/env.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { withTransaction } from '../src/utils/transaction.js';

const config = getConfig();
const email = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.SEED_SUPER_ADMIN_NAME?.trim() || 'Taskly Super Admin';
const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
if (!email || !password || password.length < 12) {
  throw new Error('Set SEED_SUPER_ADMIN_EMAIL and SEED_SUPER_ADMIN_PASSWORD (at least 12 characters) in backend/.env.');
}

const slugFor = (value, id) => `${value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45) || 'workspace'}-${String(id).slice(-8).toLowerCase()}`;
await connectDatabase(config.MONGODB_URI);
let tenantId;
let createdTenant = false;
try {
  const otherSuperAdmin = await User.findOne({ role: 'super_admin', email: { $ne: email } }).setOptions({ ownershipGuard: 'bypass:super-admin-seed-uniqueness' });
  if (otherSuperAdmin) throw new Error(`A different Super Admin already exists (${otherSuperAdmin.email}). Refusing to create a second one.`);

  const existing = await User.findOne({ email }).select('+passwordHash').setOptions({ ownershipGuard: 'bypass:super-admin-seed-lookup' });
  const userId = existing?._id ?? new mongoose.Types.ObjectId();
  tenantId = existing?.tenantId ?? new mongoose.Types.ObjectId();
  const tenant = existing?.tenantId
    ? await Tenant.findById(existing.tenantId).setOptions({ ownershipGuard: 'bypass:super-admin-seed-tenant' })
    : existing ? await Tenant.findOne({ owner: existing._id }).setOptions({ ownershipGuard: 'bypass:super-admin-seed-tenant' }) : null;
  if (existing?.tenantId && !tenant) throw new Error('The selected Super Admin has a missing workspace; repair it before seeding.');
  if (tenant) tenantId = tenant._id;
  else createdTenant = true;

  await withTransaction(async (session) => {
    const options = session ? { session } : {};
    if (!tenant) await Tenant.create([{ _id: tenantId, owner: userId, name: `${name.slice(0, 90)}'s Workspace`, slug: slugFor(name, userId) }], options);
    if (existing) {
      existing.name = name;
      existing.passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
      existing.role = 'super_admin';
      existing.status = 'active';
      existing.tenantId = tenantId;
      existing.tokenVersion += 1;
      await existing.save(options);
    } else {
      await User.create([{ _id: userId, tenantId, name, email, passwordHash: await bcrypt.hash(password, config.BCRYPT_COST), role: 'super_admin' }], options);
    }
    if (createdTenant) await AuditLog.create([{ actor: userId, tenantId, action: 'tenant.created', metadata: { source: 'super-admin-seed' } }], options);
    if (existing?.role !== 'super_admin') await AuditLog.create([{ actor: userId, targetUser: userId, tenantId, action: 'admin.role_changed', metadata: { from: existing?.role ?? 'new_account', to: 'super_admin', source: 'super-admin-seed' } }], options);
  });
  console.info(`The single Super Admin account is ready for ${email}.`);
} catch (error) {
  if (tenantId && createdTenant) await Tenant.deleteOne({ _id: tenantId }).setOptions({ ownershipGuard: 'bypass:super-admin-seed-rollback' }).catch(() => {});
  throw error;
} finally {
  await disconnectDatabase();
}
