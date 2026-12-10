import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { getConfig } from '../src/config/env.js';
import { withTransaction } from '../src/utils/transaction.js';

const apply = process.argv.includes('--apply');
const superAdminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
if (!superAdminEmail) throw new Error('Set SUPER_ADMIN_EMAIL to the existing account that should become the only Super Admin.');

const config = getConfig();
const slugFor = (name, id) => `${String(name || 'workspace').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45) || 'workspace'}-${String(id).slice(-8).toLowerCase()}`;
const resourceCollections = ['tasks', 'projects', 'budgets', 'goals', 'notifications', 'saved_views', 'task_activities'];
await connectDatabase(config.MONGODB_URI, { autoIndex: false });
try {
  const db = mongoose.connection.db;
  const users = db.collection('users');
  const tenants = db.collection('tenants');
  const existingUsers = await users.find({}, { projection: { _id: 1, name: 1, email: 1, role: 1, tenantId: 1 } }).toArray();
  if (!existingUsers.some((u) => String(u.email).toLowerCase() === superAdminEmail)) throw new Error(`SUPER_ADMIN_EMAIL ${superAdminEmail} does not match an existing user.`);

  const existingTenants = await tenants.find({}, { projection: { _id: 1, owner: 1 } }).toArray();
  const tenantOwnerCounts = new Map();
  for (const tenant of existingTenants) tenantOwnerCounts.set(String(tenant.owner), (tenantOwnerCounts.get(String(tenant.owner)) ?? 0) + 1);
  if ([...tenantOwnerCounts.values()].some((count) => count > 1)) throw new Error('Multiple existing tenants share an owner. Resolve duplicates before migration; no writes performed.');
  const duplicateSlugs = await tenants.aggregate([{ $match: { slug: { $type: 'string' } } }, { $group: { _id: '$slug', count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }, { $limit: 1 }]).toArray();
  if (duplicateSlugs.length) throw new Error(`Duplicate tenant slug detected (${duplicateSlugs[0]._id}). Resolve it before migration; no writes performed.`);
  const tenantByOwner = new Map(existingTenants.filter((t) => t.owner).map((t) => [String(t.owner), t]));
  const plans = [];
  for (const user of existingUsers) {
    const attachedTenant = user.tenantId && existingTenants.find((t) => String(t._id) === String(user.tenantId));
    if (user.tenantId && !attachedTenant) throw new Error(`User ${user.email} points at a missing tenant (${user.tenantId}). No writes performed.`);
    if (attachedTenant && String(attachedTenant.owner) !== String(user._id)) throw new Error(`User ${user.email} is linked to another user's personal workspace. Resolve membership before migration; no writes performed.`);
    const tenant = attachedTenant ?? tenantByOwner.get(String(user._id));
    plans.push({ user, tenant, createTenant: !tenant });
  }

  const orphanCounts = {};
  const resourceCounts = {};
  const userIds = existingUsers.map((u) => u._id);
  for (const collectionName of resourceCollections) {
    const collection = db.collection(collectionName);
    const total = await collection.countDocuments({ tenantId: { $exists: false } });
    const orphan = await collection.countDocuments({ tenantId: { $exists: false }, $or: [{ owner: { $exists: false } }, { owner: null }, { owner: { $nin: userIds } }] });
    orphanCounts[collectionName] = orphan;
    resourceCounts[collectionName] = total - orphan;
  }
  if (Object.values(orphanCounts).some(Boolean)) throw new Error(`Orphaned records without tenantId or owner found: ${JSON.stringify(orphanCounts)}. No writes performed.`);

  const report = {
    mode: apply ? 'APPLY' : 'DRY RUN',
    users: existingUsers.length,
    tenantsToCreate: plans.filter((x) => x.createTenant).length,
    tenantIdsToAssign: plans.filter((x) => !x.user.tenantId).length,
    resourcesToBackfill: resourceCounts,
    legacyAdminsToDemote: existingUsers.filter((u) => u.role === 'admin' || (u.role === 'super_admin' && String(u.email).toLowerCase() !== superAdminEmail)).length,
    superAdminToSet: superAdminEmail,
  };
  console.info(JSON.stringify(report, null, 2));
  if (!apply) {
    console.info('Dry run only. Review the counts and take a database backup, then rerun with --apply to write changes.');
    process.exitCode = 0;
  } else {
    await withTransaction(async (session) => {
      const options = { session };
      for (const plan of plans) {
        let tenantId = plan.tenant?._id;
        if (!tenantId) {
          tenantId = new mongoose.Types.ObjectId();
          await tenants.insertOne({ _id: tenantId, owner: plan.user._id, name: `${String(plan.user.name || 'Personal').trim().slice(0, 85)}'s Workspace`, slug: slugFor(plan.user.name, plan.user._id), status: 'active', plan: 'free', preferences: { defaultTaskView: 'all' }, createdAt: new Date(), updatedAt: new Date() }, options);
        }
        plan.tenantId = tenantId;
        await users.updateOne({ _id: plan.user._id }, { $set: { tenantId } }, options);
      }
      const superAdminPlan = plans.find((plan) => String(plan.user.email).toLowerCase() === superAdminEmail);
      await users.updateMany({ _id: { $ne: superAdminPlan.user._id }, role: { $in: ['admin', 'super_admin'] } }, { $set: { role: 'user' } }, options);
      await users.updateOne({ _id: superAdminPlan.user._id }, { $set: { role: 'super_admin' } }, options);
      const superAdminId = superAdminPlan.user._id;
      const roleChanges = plans.filter((plan) => plan.user.role !== (String(plan.user.email).toLowerCase() === superAdminEmail ? 'super_admin' : 'user'));
      if (roleChanges.length) {
        const logs = roleChanges.map((plan) => ({
          actor: superAdminId, targetUser: plan.user._id, tenantId: plan.tenantId, action: 'admin.role_changed',
          ip: '', userAgent: 'tenant-migration', metadata: { from: plan.user.role ?? 'user', to: String(plan.user.email).toLowerCase() === superAdminEmail ? 'super_admin' : 'user', migration: 'tenant-architecture' }, createdAt: new Date(),
        }));
        await db.collection('audit_logs').insertMany(logs, options);
      }
      const planByUser = new Map(plans.map((plan) => [String(plan.user._id), plan]));
      for (const name of resourceCollections) {
        const collection = db.collection(name);
        const cursor = collection.find({ tenantId: { $exists: false } }, { projection: { _id: 1, owner: 1 } });
        const writes = [];
        for await (const doc of cursor) {
          const resolvedTenantId = planByUser.get(String(doc.owner))?.tenantId;
          if (!resolvedTenantId) throw new Error(`Could not resolve a tenant for ${name}/${doc._id}.`);
          writes.push({ updateOne: { filter: { _id: doc._id, tenantId: { $exists: false } }, update: { $set: { tenantId: resolvedTenantId } } } });
          if (writes.length === 500) { await collection.bulkWrite(writes.splice(0), options); }
        }
        if (writes.length) await collection.bulkWrite(writes, options);
      }
      const auditWrites = [];
      for await (const entry of db.collection('audit_logs').find({ tenantId: { $exists: false } }, { projection: { _id: 1, actor: 1, targetUser: 1 } })) {
        const tenantId = planByUser.get(String(entry.actor ?? entry.targetUser))?.tenantId;
        if (tenantId) auditWrites.push({ updateOne: { filter: { _id: entry._id, tenantId: { $exists: false } }, update: { $set: { tenantId } } } });
        if (auditWrites.length === 500) await db.collection('audit_logs').bulkWrite(auditWrites.splice(0), options);
      }
      if (auditWrites.length) await db.collection('audit_logs').bulkWrite(auditWrites, options);
    });
    console.info('Tenant data migration finished. No records were deleted.');
  }
} finally {
  await disconnectDatabase();
}
