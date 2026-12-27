import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ChevronDown,
  FileText,
  Gift,
  Lock,
  RefreshCw,
  Shield,
} from 'lucide-react';
import type { LegalDocType } from '../types';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';

const TERMS_SECTIONS = [
  {
    title: 'Platform Scope',
    body: 'Style Expert connects beauty professionals with nearby salons looking for temporary, urgent, or permanent staff. It does not act as an employer or staffing agency.',
  },
  {
    title: 'Requirements & Truthfulness',
    body: 'Workers must provide accurate details regarding their skills, experience, working area, and uploaded certificates. Misleading profiles may be restricted.',
  },
  {
    title: 'Eligibility & Account Security',
    body: 'You must be at least 18 years old and use your own verified mobile number. Keep your verification codes private.',
  },
  {
    title: 'Data Matching Consent',
    body: 'Your skills, preferred hours, experience, and selected working radius are used to surface relevant salon opportunities near you.',
  },
  {
    title: 'Hiring & Work Disclaimer',
    body: 'All shift terms, schedules, and final agreements are arranged directly between you and the salon owner after you apply.',
  },
  {
    title: 'No Processing of Payments',
    body: 'Style Expert does not currently process wages, commissions, or booking payments inside the application.',
  },
  {
    title: 'Rules of Conduct & Termination',
    body: 'Respectful professional conduct is expected in all calls and SMS conversations. Accounts violating platform standards may be suspended.',
  },
];

const PRIVACY_SECTIONS = [
  {
    title: 'Information We Collect',
    body: 'Profile photo, full name, age, years of experience, mobile number, skills, certificates, preferred work zones, and in-app activity.',
  },
  {
    title: 'How We Use Location',
    body: 'Your selected location and radius (1–20 km) are used strictly to calculate nearby salon distances and surface relevant work opportunities.',
  },
  {
    title: 'Private Contact Protection',
    body: 'Private salon contact details remain locked until you submit an application. Likewise, your private contact data is protected under access rules.',
  },
  {
    title: 'Image Content Policy',
    body: 'Uploaded profile photos and certificates are used only for your professional identity within the marketplace.',
  },
  {
    title: 'Platform Guarantee & Non-Selling',
    body: 'We do not sell your personal phone number or profile data to third-party marketing brokers.',
  },
  {
    title: 'Privacy Requests & Notifications',
    body: 'You can manage alerts, online visibility, and location preferences inside Settings or contact support for account removal requests.',
  },
];

export function LegalPage({ forcedTab }: { forcedTab?: LegalDocType }) {
  const { type } = useParams<{ type: string }>();
  const navigate = useNavigate();

  const resolvedTab: LegalDocType =
    forcedTab ||
    (type === 'privacy' || type === 'refunds' || type === 'terms' ? type : 'terms');

  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const tabs: { key: LegalDocType; label: string; icon: typeof FileText }[] = [
    { key: 'terms', label: 'Terms', icon: FileText },
    { key: 'privacy', label: 'Privacy', icon: Lock },
    { key: 'refunds', label: 'Refunds', icon: RefreshCw },
  ];

  const activeSections = resolvedTab === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS;

  return (
    <AppShell
      title="Guidelines"
      subtitle="Platform Legal Center"
      showBack
      backTo="/worker/profile"
    >
      <div className="mx-auto max-w-2xl space-y-5">
        {/* 3-Tab Switcher matching screenshots 15–17 */}
        <div
          role="tablist"
          className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-[#0d110f] p-1.5"
        >
          {tabs.map(({ key, label, icon: Icon }) => {
            const active = resolvedTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setOpenIndex(0);
                  navigate(`/legal/${key}`, { replace: true });
                }}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors ${
                  active
                    ? 'bg-[#00e09e] text-[#041510]'
                    : 'text-[#8f9a94] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {resolvedTab === 'refunds' ? (
          <Card className="p-6 space-y-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
              <Gift className="h-5 w-5" />
            </div>
            <h2 className="text-base font-extrabold uppercase tracking-wide text-white">
              Free Community Matching
            </h2>
            <p className="text-sm text-[#c8d0cc] leading-relaxed">
              The Salon Workforce Platform currently provides job discovery, applications, and
              availability broadcasting entirely free of cost.
            </p>
            <p className="text-xs text-[#8f9a94] leading-relaxed">
              Because there are currently no active subscription fees, membership plans, or
              in-app payment gateways, no platform refund claims apply. If paid features are
              introduced in the future, updated refund and dispute terms will be published here
              before rollout.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#00e09e]">
                <Shield className="h-3.5 w-3.5" />
                {resolvedTab === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'}
              </p>
              <p className="text-xs text-[#8f9a94]">
                {resolvedTab === 'terms'
                  ? 'Draft platform guidelines presented in plain language for review prior to final legal approval.'
                  : 'Learn how Style Expert handles your profile data, location, and contact privacy.'}
              </p>
            </div>

            {activeSections.map((sec, idx) => {
              const expanded = openIndex === idx;
              return (
                <Card key={sec.title} className="overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpenIndex(expanded ? null : idx)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
                  >
                    <span className="text-sm font-semibold text-white">{sec.title}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#8f9a94] transition-transform ${
                        expanded ? 'rotate-180 text-[#00e09e]' : ''
                      }`}
                    />
                  </button>
                  {expanded && (
                    <div className="border-t border-white/8 px-4 py-3 text-xs text-[#a4b0aa] leading-relaxed">
                      {sec.body}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}

        <footer className="pt-4 text-center space-y-1 text-[11px] text-[#6c7772]">
          <p>App Version v1.0.0</p>
          <p className="uppercase tracking-[0.14em]">© 2026 Salon Workforce Platform</p>
        </footer>
      </div>
    </AppShell>
  );
}
