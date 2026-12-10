import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tenant } from '../src/models/Tenant.js';
import { tenantContext } from '../src/middleware/auth.js';

afterEach(() => vi.restoreAllMocks());

describe('authenticated tenant context', () => {
  it('resolves the owner workspace from server identity and ignores client tenant IDs', async () => {
    const workspace = { _id: 'trusted-tenant', owner: 'trusted-user', status: 'active' };
    const lookup = vi.spyOn(Tenant, 'findOne').mockResolvedValue(workspace);
    const req = { user: { id: 'trusted-user', tenantId: 'trusted-tenant' }, body: { tenantId: 'forged-tenant' }, query: { tenantId: 'forged-tenant' } };
    const next = vi.fn();

    await tenantContext(req, {}, next);

    expect(lookup).toHaveBeenCalledWith({ _id: 'trusted-tenant', owner: 'trusted-user' });
    expect(req.tenant).toBe(workspace);
    expect(next).toHaveBeenCalledOnce();
  });

  it('rejects missing and suspended personal workspaces', async () => {
    vi.spyOn(Tenant, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce({ status: 'suspended' });
    const req = { user: { id: 'trusted-user', tenantId: 'trusted-tenant' } };
    await expect(tenantContext(req, {}, vi.fn())).rejects.toMatchObject({ code: 'WORKSPACE_SETUP_REQUIRED' });
    await expect(tenantContext(req, {}, vi.fn())).rejects.toMatchObject({ code: 'WORKSPACE_SUSPENDED' });
  });
});
