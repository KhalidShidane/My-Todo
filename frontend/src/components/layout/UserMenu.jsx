import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { LogOut, Settings, ShieldCheck, User } from 'lucide-react';
import { Avatar, DropdownMenu } from '@/components/ui';
import { selectUser, signedOut } from '@/features/auth/authSlice';
import { workspaceReset } from '@/state/workspaceSlice';
import { signOut as requestSignOut } from '@/services/workspaceApi';

export function UserMenu() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const user = useSelector(selectUser);
  if (!user) return null;

  const signOut = () => {
    requestSignOut().catch(() => {});
    dispatch(workspaceReset());
    dispatch(signedOut());
    navigate('/login', { replace: true });
  };

  return (
    <DropdownMenu
      widthClass="w-60"
      header={
        <div className="mb-1 border-b border-border px-2.5 pt-1.5 pb-2.5">
          <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      }
      trigger={(props) => (
        <button type="button" {...props} aria-label="Account menu" className="rounded-full ring-offset-2 ring-offset-background">
          <Avatar name={user.name} src={user.avatarUrl} size="sm" />
        </button>
      )}
      items={[
        { label: 'Profile', icon: User, onSelect: () => navigate('/profile') },
        { label: 'Settings', icon: Settings, onSelect: () => navigate('/settings') },
        ...(user.role === 'super_admin' ? [{ label: 'Admin dashboard', icon: ShieldCheck, onSelect: () => navigate('/admin') }] : []),
        { separator: true },
        { label: 'Sign out', icon: LogOut, onSelect: signOut },
      ]}
    />
  );
}
