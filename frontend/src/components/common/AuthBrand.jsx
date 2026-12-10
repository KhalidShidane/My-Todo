import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { APP_NAME } from '@/lib/constants';
import { cn } from '@/lib/cn';

/** Brand block for the sign-in and registration screens: gradient check tile, name and tagline. */
export function AuthBrand({ className }) {
  return (
    <Link to="/" className={cn('login-brand', className)} aria-label={`${APP_NAME} home`}>
      <span className="login-brand-mark" aria-hidden="true"><Check /></span>
      <span>
        <span className="login-brand-name">{APP_NAME}</span>
        <span className="login-brand-tagline">Plan • Organize • Achieve</span>
      </span>
    </Link>
  );
}
