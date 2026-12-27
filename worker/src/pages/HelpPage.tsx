import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  HelpCircle,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';

const FAQS = [
  {
    q: 'How do I discover nearby salon jobs?',
    a: 'Open Home to browse matching salon openings sorted by distance and your saved skills. Use search or Urgent, Temporary, Permanent, and Distance filters together.',
  },
  {
    q: 'How do I apply and unlock salon contact details?',
    a: 'Open any active job card and tap Apply & Unlock Contact. As soon as your application is confirmed, Call and SMS buttons unlock immediately for that salon.',
  },
  {
    q: 'Why can’t I see a salon phone number before applying?',
    a: 'To protect privacy for both salon owners and professionals, contact details are kept hidden until a real application is recorded.',
  },
  {
    q: 'How does Availability Broadcasting work?',
    a: 'Open Your Activity → Availability and complete the 6-step setup (work type, skills, shift timing, location/radius, preview matches, and go live). You can pause or edit it anytime.',
  },
  {
    q: 'How do I edit my skills, certificates, or work zones?',
    a: 'Go to Profile. Update your photo, age, experience, preferred hours, predefined or custom skills, certificates, and up to 3 preferred work zones within 1–20 km.',
  },
  {
    q: 'Is there any platform fee to use Style Expert?',
    a: 'No. Style Expert is currently free to use for discovering jobs, applying, and broadcasting your availability.',
  },
];

const ISSUES_RESOLVED = [
  'Account & OTP issues',
  'Profile photo issues',
  'Job discovery questions',
  'Application status help',
  'Location & radius setup',
  'Certificate uploads',
  'Contact unlock issues',
  'Feedback & suggestions',
];

export function HelpPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <AppShell
      title="Help & Support"
      subtitle="Worker Client Care"
      showBack
      backTo="/worker/profile"
    >
      <div className="mx-auto max-w-2xl space-y-5">
        <Card className="p-6 text-center space-y-2">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
            <HelpCircle className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-white">Need help? Contact us directly.</h2>
          <p className="text-xs text-[#8f9a94] max-w-md mx-auto leading-relaxed">
            Choose a channel below to reach the Style Expert support team. Usually replies within
            24 hours.
          </p>
        </Card>

        <div className="space-y-2.5">
          <a
            href="mailto:support@styleexpert.in?subject=Style%20Expert%20Worker%20Support"
            className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0d110f] p-4 hover:border-[#00e09e]/45 transition-colors"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
                <Mail className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Email Customer Support</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8f9a94]">
                  Send Support Request
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-[#7c8782]" />
          </a>

          <a
            href="tel:+917396612477"
            className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0d110f] p-4 hover:border-[#00e09e]/45 transition-colors"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
                <Phone className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Call Customer Support</p>
                <p className="font-mono text-xs font-semibold text-[#00e09e] tabular-nums">
                  73966 12477
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-[#7c8782]" />
          </a>
        </div>

        {/* Issues We Resolve matching screenshot 14 */}
        <Card className="p-5 space-y-3">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
            <Clock className="h-4 w-4" />
            Issues We Resolve
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#c8d0cc]">
            {ISSUES_RESOLVED.map((issue) => (
              <li key={issue} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#00e09e]" aria-hidden="true" />
                {issue}
              </li>
            ))}
          </ul>
        </Card>

        {/* FAQs Accordion */}
        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#98a39e]">
            Frequently Asked Questions
          </p>
          {FAQS.map((item, idx) => {
            const expanded = openIdx === idx;
            return (
              <Card key={item.q} className="overflow-hidden">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenIdx(expanded ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
                >
                  <span className="text-sm font-semibold text-white">{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#8f9a94] transition-transform ${
                      expanded ? 'rotate-180 text-[#00e09e]' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <div className="border-t border-white/8 px-4 py-3 text-xs text-[#a4b0aa] leading-relaxed">
                    {item.a}
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        {/* Quick Resource Links matching screenshot 14 */}
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#98a39e]">
            <Shield className="h-3.5 w-3.5 text-[#00e09e]" />
            Quick Resource Links
          </p>
          <Card className="divide-y divide-white/8 overflow-hidden">
            <Link
              to="/legal/terms"
              className="flex items-center justify-between px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-white/5"
            >
              <span className="flex items-center gap-3">
                <FileText className="h-4 w-4 text-[#00e09e]" />
                Terms &amp; Conditions
              </span>
              <ChevronRight className="h-4 w-4 text-[#7c8782]" />
            </Link>
            <Link
              to="/legal/privacy"
              className="flex items-center justify-between px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-white/5"
            >
              <span className="flex items-center gap-3">
                <Lock className="h-4 w-4 text-[#00e09e]" />
                Privacy Policy
              </span>
              <ChevronRight className="h-4 w-4 text-[#7c8782]" />
            </Link>
            <Link
              to="/legal/refunds"
              className="flex items-center justify-between px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-white/5"
            >
              <span className="flex items-center gap-3">
                <RefreshCw className="h-4 w-4 text-[#00e09e]" />
                Refund Policy
              </span>
              <ChevronRight className="h-4 w-4 text-[#7c8782]" />
            </Link>
          </Card>
        </div>

        <footer className="pt-4 text-center space-y-1 text-[11px] text-[#6c7772]">
          <p>App Version 1.0.0</p>
          <p className="uppercase tracking-[0.14em]">© 2026 Salon Workforce Platform</p>
        </footer>
      </div>
    </AppShell>
  );
}
