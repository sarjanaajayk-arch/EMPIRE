import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  LogOut,
  Play,
  Shield,
  Smartphone,
  Volume2,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { notificationService } from '../services/api';
import type { AppSettings, NotificationChimeKey } from '../types';
import { playNotificationChime } from '../utils/sound';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Toggle } from '../components/ui/Toggle';

const CHIMES: { key: NotificationChimeKey; label: string }[] = [
  { key: 'match_alert', label: 'Match Alert' },
  { key: 'deal_chord', label: 'Deal Chord' },
  { key: 'soft_ping', label: 'Soft Ping' },
];

export function SettingsPage() {
  const { worker, settings, updateSettings, signOut, requestAccountDeletion, showToast } = useAuth();
  const navigate = useNavigate();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const safeUpdateSettings = async (patch: Partial<AppSettings>) => {
    try {
      await updateSettings(patch);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save setting.', 'error');
    }
  };

  const handleChimeSelect = async (key: NotificationChimeKey) => {
    playNotificationChime(key);
    await safeUpdateSettings({ selectedChime: key });
    showToast(`Alert chime set to ${key.replace('_', ' ')}.`, 'info');
  };

  const handleLocationToggle = async (next: boolean) => {
    if (next && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async () => {
          await safeUpdateSettings({ locationAccess: true });
          showToast('Location access enabled.', 'success');
        },
        async () => {
          await safeUpdateSettings({ locationAccess: false });
          showToast('Location permission was blocked by browser settings.', 'error');
        },
      );
      return;
    }
    await safeUpdateSettings({ locationAccess: next });
  };

  const handlePushToggle = async (next: boolean) => {
    if (!next) {
      await safeUpdateSettings({ pushNotifications: false });
      if (worker) {
        await notificationService.disableDeviceTokens(worker.id).catch(() => undefined);
      }
      showToast('Push notifications disabled for this device.', 'info');
      return;
    }

    if (typeof Notification === 'undefined') {
      showToast('Browser notifications are not supported on this device.', 'info');
      return;
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      await safeUpdateSettings({ pushNotifications: false });
      showToast('Notification permission was not granted.', 'info');
      return;
    }

    if (!worker) return;
    const token = await notificationService.registerDeviceToken(worker.id);
    if (!token) {
      await safeUpdateSettings({ pushNotifications: false });
      showToast(
        'Push setup is unavailable right now (missing web push configuration or service worker).',
        'info',
      );
      return;
    }

    await safeUpdateSettings({ pushNotifications: true });
    showToast('Push notifications enabled for this device.', 'success');
  };

  const handleLogout = async () => {
    await signOut();
    showToast('Session ended.', 'info');
    navigate('/login', { replace: true });
  };

  const handleRequestDeletion = async () => {
    setDeletingAccount(true);
    try {
      await requestAccountDeletion();
      showToast('Account deletion requested and active contact grants revoked.', 'info');
      navigate('/login', { replace: true });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to submit account deletion request.',
        'error',
      );
    } finally {
      setDeletingAccount(false);
      setConfirmDeleteOpen(false);
    }
  };

  return (
    <AppShell title="Settings" showBack backTo="/worker/profile">
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Notification Alerts matching screenshot 12 */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7c8782]">
                System Options
              </p>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Notification Alerts
              </h2>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            <Toggle
              checked={settings.jobAlerts}
              onChange={(jobAlerts) => safeUpdateSettings({ jobAlerts })}
              label="Job Alerts"
              description="Notify when matching salons post nearby openings"
            />
            <Toggle
              checked={settings.notificationSounds}
              onChange={(notificationSounds) => safeUpdateSettings({ notificationSounds })}
              label="Notification Sounds"
              description="Play chime preview for alerts and updates"
            />
          </div>

          <div className="space-y-2.5 pt-3 border-t border-white/8">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#00e09e]">
              <Volume2 className="h-3.5 w-3.5" />
              Audition Chimes Live
            </p>
            <div className="grid grid-cols-3 gap-2">
              {CHIMES.map(({ key, label }) => {
                const active = settings.selectedChime === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleChimeSelect(key)}
                    className={`h-10 rounded-xl border text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      active
                        ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
                        : 'bg-[#131815] border-white/10 text-[#c8d0cc] hover:border-[#00e09e]/40'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Privacy Settings */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7c8782]">
                Security Parameters
              </p>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Privacy Settings
              </h2>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            <Toggle
              checked={settings.showOnlineStatus}
              onChange={(showOnlineStatus) => safeUpdateSettings({ showOnlineStatus })}
              label="Show Online Status"
              description="Let matching salons see when your availability broadcast is active"
            />
            <Toggle
              checked={settings.shareAnalytics}
              onChange={(shareAnalytics) => safeUpdateSettings({ shareAnalytics })}
              label="Share Analytics"
              description="Help improve local matching accuracy anonymously"
            />
          </div>
        </Card>

        {/* Native Access */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7c8782]">
                System Integration
              </p>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Device Access
              </h2>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            <Toggle
              checked={settings.locationAccess}
              onChange={handleLocationToggle}
              label="Location Access"
              description={settings.locationAccess ? 'Granted for nearby matching' : 'Manual area mode'}
            />
            <Toggle
              checked={settings.pushNotifications}
              onChange={handlePushToggle}
              label="Push Notifications"
              description={settings.pushNotifications ? 'Enabled in browser' : 'Not granted'}
            />
          </div>
        </Card>

        {/* Smart Match Engine */}
        <Card className="p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
                <Zap className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-white">
                  Smart Match Engine
                </p>
                <p className="text-xs text-[#8f9a94]">
                  {settings.smartMatchEngine
                    ? 'Automatic distance & skill ranking active'
                    : 'Manual browsing order'}
                </p>
              </div>
            </div>
            <Toggle
              checked={settings.smartMatchEngine}
              onChange={(smartMatchEngine) => safeUpdateSettings({ smartMatchEngine })}
              label=""
            />
          </div>
        </Card>

        {/* Resource Links matching screenshot 13 */}
        <div className="space-y-2">
          <Link
            to="/worker/help"
            className="flex h-13 items-center justify-between rounded-2xl border border-[#00e09e]/30 bg-[#0b1914] px-4 text-xs font-bold uppercase tracking-wider text-[#00e09e]"
          >
            <span className="flex items-center gap-3">
              <Play className="h-4 w-4" />
              How Style Expert Works
            </span>
            <ChevronRight className="h-4 w-4" />
          </Link>
          <Link
            to="/worker/help"
            className="flex h-13 items-center justify-between rounded-2xl border border-white/8 bg-[#0e1311] px-4 text-xs font-bold uppercase tracking-wider text-white"
          >
            Help &amp; Customer Support
            <ChevronRight className="h-4 w-4 text-[#7c8782]" />
          </Link>
          <Link
            to="/legal/terms"
            className="flex h-13 items-center justify-between rounded-2xl border border-white/8 bg-[#0e1311] px-4 text-xs font-bold uppercase tracking-wider text-white"
          >
            Terms &amp; Conditions
            <ChevronRight className="h-4 w-4 text-[#7c8782]" />
          </Link>
          <Link
            to="/legal/privacy"
            className="flex h-13 items-center justify-between rounded-2xl border border-white/8 bg-[#0e1311] px-4 text-xs font-bold uppercase tracking-wider text-white"
          >
            Privacy Policy
            <ChevronRight className="h-4 w-4 text-[#7c8782]" />
          </Link>
        </div>

        {/* Danger Zone */}
        <div className="pt-2 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-red-400">
            Session &amp; Account
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-12 w-full items-center justify-between rounded-xl border border-white/10 bg-[#0e1311] px-4 text-xs font-bold uppercase tracking-wider text-[#d8dfdc] hover:border-red-500/35 hover:text-red-400 transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <LogOut className="h-4 w-4" />
              Logout Session
            </span>
            <ChevronRight className="h-4 w-4 text-[#7c8782]" />
          </button>

          {!confirmDeleteOpen ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="flex h-12 w-full items-center justify-between rounded-xl border border-red-500/20 bg-red-500/6 px-4 text-xs font-bold uppercase tracking-wider text-red-400 hover:bg-red-500/12 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4" />
                Request Account Deletion
              </span>
              <ChevronRight className="h-4 w-4 text-red-400/70" />
            </button>
          ) : (
            <Card className="border-red-500/35 bg-red-950/20 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-red-400 mt-0.5 shrink-0" />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-red-300">Confirm Account Deletion Request</p>
                  <p className="text-[#c8d0cc] leading-relaxed">
                    This marks your account pending deletion, pauses your availability, disables
                    push notifications, withdraws active applications, and revokes contact grants.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={deletingAccount}
                  onClick={() => setConfirmDeleteOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={deletingAccount}
                  onClick={handleRequestDeletion}
                >
                  Confirm Deletion Request
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>
    </AppShell>
  );
}
