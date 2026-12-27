import { NavLink } from 'react-router-dom';
import { Home, Activity, User } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/worker/home', label: 'Home', icon: Home },
  { to: '/worker/activity', label: 'Your Activity', icon: Activity },
  { to: '/worker/profile', label: 'Profile', icon: User },
];

export function BottomNav() {
  return (
    <div className="fixed bottom-3 left-0 right-0 z-40 flex justify-center px-4 pointer-events-none lg:bottom-5">
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto grid w-full max-w-[360px] grid-cols-3 rounded-2xl border border-white/10 bg-[#0b100e]/92 px-2 py-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.72)] backdrop-blur-xl"
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00e09e] ${
                isActive ? 'text-[#00e09e]' : 'text-[#7c8782] hover:text-[#cfd7d3]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 h-0.5 w-8 rounded-full bg-[#00e09e] shadow-[0_0_10px_#00e09e]"
                  />
                )}
                <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.3 : 1.8} />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
