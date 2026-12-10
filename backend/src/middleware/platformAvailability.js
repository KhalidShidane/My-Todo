import { PlatformSetting } from '../services/models.repository.js';
import { serviceUnavailable } from '../utils/ApiError.js';

export async function platformAvailability(req, _res, next) {
  if (req.user?.role === 'super_admin') return next();
  const settings = await PlatformSetting.findById('platform').select('maintenance');
  if (settings?.maintenance?.enabled) throw serviceUnavailable('MAINTENANCE_MODE', settings.maintenance.message || 'Taskly is temporarily unavailable for maintenance.');
  next();
}
