import { User } from '../models/User.js';
export const findActiveUserForRequest = (id) => User.findById(id);
export function touchLastActive(user) {
  const now = Date.now();
  if (!user.lastActiveAt || now - user.lastActiveAt.getTime() > 60_000) {
    user.lastActiveAt = new Date(now);
    user.save().catch(() => {});
  }
}
