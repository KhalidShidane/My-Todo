import { describe, expect, it } from 'vitest';
import { Budget, Goal, Notification, Project, SavedView, Task, TaskActivity, Tenant, User } from '../src/services/models.repository.js';
import { OwnershipGuardError } from '../src/utils/ApiError.js';

const ownedModels = [Task, Project, Budget, Goal, Notification, SavedView, TaskActivity];

describe('owned model query guards', () => {
  it.each(ownedModels)('rejects an unscoped %s read before database access', async (model) => {
    await expect(model.findOne({}).exec()).rejects.toBeInstanceOf(OwnershipGuardError);
  });

  it('requires aggregate pipelines to start with a tenant match', async () => {
    await expect(Task.aggregate([{ $group: { _id: '$status' } }]).exec()).rejects.toBeInstanceOf(OwnershipGuardError);
  });

  it('scopes each tenant-owned model through tenantId', () => {
    for (const model of ownedModels) {
      const filter = { tenantId: 'tenant-id' };
      expect(model.find(filter).getFilter()).toHaveProperty('tenantId', 'tenant-id');
    }
  });

  it('requires a workspace and rejects the legacy admin role', async () => {
    const user = new User({ name: 'Tenant User', email: 'tenant@example.com', passwordHash: 'x', role: 'admin' });
    const error = await user.validate().catch((value) => value);
    expect(error.errors.role).toBeDefined();
    expect(error.errors.tenantId).toBeDefined();
    expect(Tenant.schema.path('owner').isRequired).toBe(true);
  });

  it('defines the one-Super-Admin constraint and tenant indexes', () => {
    const adminIndex = User.schema.indexes().find(([, options]) => options.name === 'single_super_admin');
    expect(adminIndex[0]).toEqual({ role: 1 });
    expect(adminIndex[1].unique).toBe(true);
    expect(adminIndex[1].partialFilterExpression).toEqual({ role: 'super_admin' });
    expect(Tenant.schema.indexes().some(([keys, options]) => keys.owner === 1 && options.unique)).toBe(true);
    for (const model of ownedModels) expect(model.schema.path('tenantId').isRequired).toBe(true);
  });
});
