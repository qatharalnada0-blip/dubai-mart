import React, { useEffect, useState } from 'react';
import { Bluetooth, CheckCircle2, Download, Printer, RefreshCw, Shield, ShieldCheck, Trash2, Upload, Usb } from 'lucide-react';
import {
  exportFullBackupJson,
  restoreBackupJson,
  saveSettingsSection,
  updateUserAccount,
} from '@/src/services/posService';
import { deletePendingSaleOffline, type PendingOfflineSale } from '@/src/lib/offlineDb';
import {
  clearPreferredPrinter,
  isNativeAndroid,
  listNativeBluetoothPrinters,
  listNativeUsbPrinters,
  loadPreferredPrinter,
  printViaNativeBluetooth,
  printViaNativeUsb,
  savePreferredPrinter,
  type BluetoothPrinterDevice,
  type SavedPrinterConfig,
  type UsbPrinterDevice,
} from '@/src/lib/nativePlatform';
import { encodeTestReceiptToEscPosBase64 } from '@/src/lib/escPos';
import {
  formatPKR,
  toDateObj,
  type AppSettings,
  type AuditLog,
  type SinglePaymentMethod,
  type UserProfile,
  type UserRole,
} from '@/src/types/pos';

interface SettingsUsersViewProps {
  user: UserProfile;
  settings: AppSettings;
  users: UserProfile[];
  auditLogs: AuditLog[];
  pendingOfflineSales: PendingOfflineSale[];
  onSyncNow: () => Promise<void>;
  onRefreshQueue: () => Promise<void>;
  onOpenPrivacyPolicy?: () => void;
  onPrinterConfigChanged?: (cfg: SavedPrinterConfig | null) => void;
}

export const SettingsUsersView: React.FC<SettingsUsersViewProps> = ({
  user,
  settings,
  users,
  auditLogs,
  pendingOfflineSales,
  onSyncNow,
  onRefreshQueue,
  onOpenPrivacyPolicy,
  onPrinterConfigChanged,
}) => {
  const [tab, setTab] = useState<'settings' | 'users' | 'printer' | 'sync' | 'backup' | 'audit'>('settings');
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [savedPrinter, setSavedPrinter] = useState<SavedPrinterConfig | null>(null);
  const [btDevices, setBtDevices] = useState<BluetoothPrinterDevice[]>([]);
  const [usbDevices, setUsbDevices] = useState<UsbPrinterDevice[]>([]);
  const [printerPaperSize, setPrinterPaperSize] = useState<'58mm' | '80mm'>(settings.pos.paperSize);
  const [printerBusy, setPrinterBusy] = useState(false);
  const [printerError, setPrinterError] = useState<string | null>(null);
  const runningOnAndroid = isNativeAndroid();

  useEffect(() => {
    void loadPreferredPrinter().then((cfg) => {
      if (cfg) {
        setSavedPrinter(cfg);
        setPrinterPaperSize(cfg.paperSize);
      }
    });
  }, []);

  const handleScanBluetooth = async () => {
    setPrinterBusy(true);
    setPrinterError(null);
    try {
      const devices = await listNativeBluetoothPrinters();
      setBtDevices(devices);
      if (devices.length === 0) {
        setStatusMsg('No paired Bluetooth printers found. Pair your thermal printer in Android Bluetooth Settings first.');
      } else {
        setStatusMsg(`Found ${devices.length} paired Bluetooth device${devices.length === 1 ? '' : 's'}.`);
      }
    } catch (err) {
      setPrinterError(err instanceof Error ? err.message : 'Unable to scan Bluetooth printers.');
    } finally {
      setPrinterBusy(false);
    }
  };

  const handleScanUsb = async () => {
    setPrinterBusy(true);
    setPrinterError(null);
    try {
      const devices = await listNativeUsbPrinters();
      setUsbDevices(devices);
      if (devices.length === 0) {
        setStatusMsg('No USB OTG thermal printers detected. Check the OTG adapter and printer power.');
      } else {
        setStatusMsg(`Found ${devices.length} connected USB device${devices.length === 1 ? '' : 's'}.`);
      }
    } catch (err) {
      setPrinterError(err instanceof Error ? err.message : 'Unable to scan USB printers.');
    } finally {
      setPrinterBusy(false);
    }
  };

  const handleSelectPrinter = async (cfg: SavedPrinterConfig) => {
    await savePreferredPrinter(cfg);
    setSavedPrinter(cfg);
    onPrinterConfigChanged?.(cfg);
    setPrinterError(null);
    setStatusMsg(`Saved default printer: ${cfg.displayName} (${cfg.paperSize}).`);
  };

  const handleClearPrinter = async () => {
    await clearPreferredPrinter();
    setSavedPrinter(null);
    onPrinterConfigChanged?.(null);
    setStatusMsg('Cleared default direct thermal printer.');
  };

  const handlePrintTestReceipt = async () => {
    if (!savedPrinter || savedPrinter.type === 'system') {
      window.print();
      return;
    }
    setPrinterBusy(true);
    setPrinterError(null);
    try {
      const payload = encodeTestReceiptToEscPosBase64(
        savedPrinter.paperSize,
        settings.business.businessName,
        settings.business.contactNumber
      );
      if (savedPrinter.type === 'bluetooth' && savedPrinter.address) {
        await printViaNativeBluetooth(savedPrinter.address, payload);
      } else if (savedPrinter.type === 'usb' && savedPrinter.deviceName) {
        await printViaNativeUsb(savedPrinter.deviceName, payload);
      } else {
        throw new Error('Selected printer configuration is incomplete.');
      }
      setStatusMsg(`Test receipt sent to ${savedPrinter.displayName}.`);
    } catch (err) {
      setPrinterError(err instanceof Error ? err.message : 'Test print failed.');
    } finally {
      setPrinterBusy(false);
    }
  };

  const handleSaveAllSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettingsSection('business', localSettings.business, user);
      await saveSettingsSection('pos', localSettings.pos, user);
      await saveSettingsSection('inventory', localSettings.inventory, user);
      await saveSettingsSection('financial', localSettings.financial, user);
      setStatusMsg('All settings saved to Cloud Firestore.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    const json = await exportFullBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dubai-mart-pos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Full database backup exported.');
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const text = await file.text();
      const count = await restoreBackupJson(text, user);
      setStatusMsg(`Restored ${count} catalog & master records successfully.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg w-fit">
        {(
          [
            { id: 'settings', label: 'App Settings' },
            { id: 'users', label: 'Employees & Roles' },
            { id: 'printer', label: 'Thermal Printer Setup' },
            { id: 'sync', label: `Sync Queue (${pendingOfflineSales.length})` },
            { id: 'backup', label: 'Backup & Restore' },
            { id: 'audit', label: 'Audit Logs' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
              tab === t.id ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900">
          {statusMsg}
        </div>
      )}

      {tab === 'settings' && (
        <form onSubmit={handleSaveAllSettings} className="space-y-5 max-w-4xl text-xs">
          <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold border-b border-[#E6DDD0] pb-2">Business Settings</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Business Name</label>
                <input value={localSettings.business.businessName} onChange={(e) => setLocalSettings({ ...localSettings, business: { ...localSettings.business, businessName: e.target.value } })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Contact / WhatsApp</label>
                <input value={localSettings.business.contactNumber} onChange={(e) => setLocalSettings({ ...localSettings, business: { ...localSettings.business, contactNumber: e.target.value } })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Address</label>
                <input value={localSettings.business.address} onChange={(e) => setLocalSettings({ ...localSettings, business: { ...localSettings.business, address: e.target.value } })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Receipt Footer</label>
                <input value={localSettings.business.receiptFooter} onChange={(e) => setLocalSettings({ ...localSettings, business: { ...localSettings.business, receiptFooter: e.target.value } })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
            </div>
          </div>

          <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold border-b border-[#E6DDD0] pb-2">POS &amp; Financial Settings</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Default Paper Size</label>
                <select value={localSettings.pos.paperSize} onChange={(e) => setLocalSettings({ ...localSettings, pos: { ...localSettings.pos, paperSize: e.target.value as '58mm' | '80mm' } })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  <option value="80mm">80mm Thermal</option>
                  <option value="58mm">58mm Thermal</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Default Payment Method</label>
                <select value={localSettings.pos.defaultPaymentMethod} onChange={(e) => setLocalSettings({ ...localSettings, pos: { ...localSettings.pos, defaultPaymentMethod: e.target.value as SinglePaymentMethod } })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Low Stock Threshold</label>
                <input type="number" min="0" value={localSettings.inventory.defaultLowStockThreshold} onChange={(e) => setLocalSettings({ ...localSettings, inventory: { ...localSettings.inventory, defaultLowStockThreshold: Number(e.target.value) } })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
            </div>

            <div className="pt-2 flex flex-wrap gap-6">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={localSettings.financial.taxEnabled} onChange={(e) => setLocalSettings({ ...localSettings, financial: { ...localSettings.financial, taxEnabled: e.target.checked } })} />
                Enable Sales Tax (Disabled by default)
              </label>
              {localSettings.financial.taxEnabled && (
                <div className="flex items-center gap-2">
                  <span>Tax Rate %:</span>
                  <input type="number" step="any" min="0" value={localSettings.financial.taxRatePercent} onChange={(e) => setLocalSettings({ ...localSettings, financial: { ...localSettings.financial, taxRatePercent: Number(e.target.value) } })} className="w-20 font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded px-2 py-1" />
                </div>
              )}
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={localSettings.pos.allowOrderDiscount} onChange={(e) => setLocalSettings({ ...localSettings, pos: { ...localSettings.pos, allowOrderDiscount: e.target.checked } })} />
                Allow Order-Level Discounts
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={saving} className="px-6 py-3 rounded-lg bg-[#24140E] text-[#FAF6F0] font-bold">
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
            {onOpenPrivacyPolicy && (
              <button
                type="button"
                onClick={onOpenPrivacyPolicy}
                className="flex items-center gap-2 px-4 py-3 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] font-semibold text-[#24140E]"
              >
                <ShieldCheck className="w-4 h-4 text-[#A87718]" />
                Privacy Policy &amp; Data Safety
              </button>
            )}
          </div>
        </form>
      )}

      {tab === 'users' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#A87718]" />
            <h3 className="font-display text-lg font-bold">Employee &amp; Role Management</h3>
          </div>
          <p className="text-xs text-[#6E584B]">
            New staff members who sign in with Google start as CASHIER. Promote trusted managers to ADMIN or deactivate accounts below.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                  <th className="py-2 text-left font-semibold">Name</th>
                  <th className="py-2 text-left font-semibold">Email</th>
                  <th className="py-2 text-left font-semibold">Role</th>
                  <th className="py-2 text-left font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.uid} className="border-b border-[#E6DDD0]/60">
                    <td className="py-2.5 font-semibold">{u.displayName}</td>
                    <td className="py-2.5 text-[#6E584B]">{u.email}</td>
                    <td className="py-2.5">
                      <select
                        value={u.role}
                        disabled={u.uid === user.uid}
                        onChange={(e) => updateUserAccount(u.uid, { role: e.target.value as UserRole, active: u.active, displayName: u.displayName }, user)}
                        className="bg-[#FAF6F0] border border-[#E6DDD0] rounded px-2 py-1 font-semibold"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="CASHIER">CASHIER</option>
                      </select>
                    </td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        disabled={u.uid === user.uid}
                        onClick={() => updateUserAccount(u.uid, { role: u.role, active: !u.active, displayName: u.displayName }, user)}
                        className={`px-2.5 py-1 rounded font-semibold ${u.active ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}
                      >
                        {u.active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'printer' && (
        <div className="space-y-4 max-w-3xl text-xs leading-relaxed">
          <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-[#A87718]" />
                <h3 className="font-display text-lg font-bold">Android Bluetooth &amp; USB Thermal Printers</h3>
              </div>
              <select
                value={printerPaperSize}
                onChange={async (e) => {
                  const nextSize = e.target.value as '58mm' | '80mm';
                  setPrinterPaperSize(nextSize);
                  if (savedPrinter) {
                    await handleSelectPrinter({ ...savedPrinter, paperSize: nextSize });
                  }
                }}
                className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-1.5 font-semibold"
              >
                <option value="80mm">80mm Roll (48 chars)</option>
                <option value="58mm">58mm Roll (32 chars)</option>
              </select>
            </div>

            {savedPrinter && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    <strong>Default Printer:</strong> {savedPrinter.displayName} ({savedPrinter.type.toUpperCase()} · {savedPrinter.paperSize})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {runningOnAndroid && savedPrinter.type !== 'system' && (
                    <button
                      type="button"
                      disabled={printerBusy}
                      onClick={handlePrintTestReceipt}
                      className="px-3 py-1.5 rounded bg-[#24140E] text-[#FAF6F0] font-semibold disabled:opacity-60"
                    >
                      Print Test Slip
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearPrinter}
                    className="p-1.5 rounded border border-emerald-300 text-emerald-900 hover:bg-emerald-100"
                    title="Clear default printer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {printerError && (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-red-800">
                {printerError}
              </div>
            )}

            {runningOnAndroid ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={printerBusy}
                    onClick={handleScanBluetooth}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold disabled:opacity-60"
                  >
                    <Bluetooth className="w-4 h-4 text-[#C6922C]" />
                    Scan Paired Bluetooth Printers
                  </button>
                  <button
                    type="button"
                    disabled={printerBusy}
                    onClick={handleScanUsb}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] text-[#24140E] font-semibold disabled:opacity-60"
                  >
                    <Usb className="w-4 h-4 text-[#A87718]" />
                    Scan USB OTG Printers
                  </button>
                </div>

                {btDevices.length > 0 && (
                  <div className="space-y-2">
                    <div className="font-semibold text-[#6E584B]">Paired Bluetooth Devices</div>
                    <div className="divide-y divide-[#E6DDD0] border border-[#E6DDD0] rounded-lg">
                      {btDevices.map((d) => (
                        <div key={d.address} className="p-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="font-semibold text-[#24140E]">{d.name || 'Bluetooth Printer'}</div>
                            <div className="font-mono-num text-[11px] text-[#6E584B]">{d.address}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectPrinter({
                                type: 'bluetooth',
                                address: d.address,
                                displayName: d.name || d.address,
                                paperSize: printerPaperSize,
                              })
                            }
                            className="px-3 py-1.5 rounded bg-[#C6922C] text-[#24140E] font-bold"
                          >
                            Use Printer
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {usbDevices.length > 0 && (
                  <div className="space-y-2">
                    <div className="font-semibold text-[#6E584B]">Connected USB OTG Devices</div>
                    <div className="divide-y divide-[#E6DDD0] border border-[#E6DDD0] rounded-lg">
                      {usbDevices.map((d) => (
                        <div key={d.deviceName} className="p-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="font-semibold text-[#24140E]">{d.productName || 'USB Thermal Printer'}</div>
                            <div className="font-mono-num text-[11px] text-[#6E584B]">
                              VID:{d.vendorId} PID:{d.productId}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectPrinter({
                                type: 'usb',
                                deviceName: d.deviceName,
                                displayName: d.productName || `USB Printer ${d.productId}`,
                                paperSize: printerPaperSize,
                              })
                            }
                            className="px-3 py-1.5 rounded bg-[#C6922C] text-[#24140E] font-bold"
                          >
                            Use Printer
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg bg-[#FAF6F0] border border-[#E6DDD0] p-3 text-[#6E584B]">
                Direct Bluetooth SPP and USB OTG ESC/POS printer discovery activates automatically inside the <strong>Dubai Mart POS</strong> Android app. On desktop browsers, use standard OS printing below.
              </div>
            )}
          </div>

          <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-3">
            <h4 className="font-display text-base font-bold">58mm &amp; 80mm Thermal Printer Setup Guide</h4>
            <p className="text-[#6E584B]">
              Receipts preserve identical 58mm and 80mm layouts across browser print (<code className="font-mono-num">window.print()</code>) and direct Android ESC/POS printing.
            </p>
            <ol className="list-decimal pl-5 space-y-2 text-[#24140E]">
              <li><strong>Android App (Bluetooth):</strong> Pair your 58mm or 80mm thermal printer once in Android Bluetooth Settings, grant Nearby Devices permission when prompted, then tap <em>Scan Paired Bluetooth Printers</em> above.</li>
              <li><strong>Android App (USB OTG):</strong> Plug your USB printer via an OTG cable, tap <em>Scan USB OTG Printers</em>, select it, and accept the Android USB permission dialog.</li>
              <li><strong>Windows / macOS Desktop Browser:</strong> Install your thermal printer driver as Default Printer, and in Chrome/Edge Print Dialog disable <em>Headers and footers</em> and set <em>Margins</em> to <strong>None</strong>.</li>
            </ol>
          </div>
        </div>
      )}

      {tab === 'sync' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold">Offline Synchronization Queue</h3>
              <p className="text-[#6E584B]">Bills created while offline are stored in IndexedDB with unique idempotency keys and synced once.</p>
            </div>
            <button type="button" onClick={onSyncNow} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">
              <RefreshCw className="w-3.5 h-3.5" /> Sync Now
            </button>
          </div>

          {pendingOfflineSales.length === 0 ? (
            <p className="text-[#6E584B] py-6">No offline transactions in queue.</p>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                  <th className="py-2 text-left">Invoice</th>
                  <th className="py-2 text-left">Time</th>
                  <th className="py-2 text-right">Total</th>
                  <th className="py-2 text-left pl-4">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingOfflineSales.map((item) => (
                  <tr key={item.id} className="border-b border-[#E6DDD0]/60">
                    <td className="py-2 font-mono-num font-bold">{item.invoiceNumber}</td>
                    <td className="py-2 font-mono-num text-[#6E584B]">{new Date(item.clientCreatedAt).toLocaleString('en-PK')}</td>
                    <td className="py-2 text-right font-mono-num">{formatPKR(item.grandTotal)}</td>
                    <td className="py-2 pl-4">
                      <span className={item.syncStatus === 'SYNCED' ? 'text-emerald-800 font-semibold' : item.syncStatus === 'FAILED' ? 'text-red-700 font-semibold' : 'text-amber-800 font-semibold'}>
                        {item.syncStatus}
                      </span>
                      {item.lastError && <div className="text-[11px] text-red-700">{item.lastError}</div>}
                    </td>
                    <td className="py-2 text-right">
                      {item.syncStatus === 'SYNCED' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deletePendingSaleOffline(item.id);
                            await onRefreshQueue();
                          }}
                          className="text-[#6E584B] underline"
                        >
                          Clear
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'backup' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-4 max-w-2xl text-xs">
          <h3 className="font-display text-lg font-bold">Database Backup &amp; Restore</h3>
          <p className="text-[#6E584B]">
            Export a complete JSON snapshot of products, raw materials, recipes, sales, purchases, expenses, and settings, or restore catalog and master records from a saved backup.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={handleExportBackup} className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">
              <Download className="w-4 h-4" /> Export Full JSON Backup
            </button>
            <label className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] font-semibold cursor-pointer">
              <Upload className="w-4 h-4" /> Restore from Backup JSON
              <input type="file" accept=".json,application/json" onChange={handleRestoreBackup} className="hidden" />
            </label>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 overflow-x-auto text-xs">
          <h3 className="font-display text-lg font-bold mb-3">System Audit Trail</h3>
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left">Timestamp</th>
                <th className="py-2 text-left">User</th>
                <th className="py-2 text-left">Action</th>
                <th className="py-2 text-left">Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.slice(0, 100).map((log) => (
                <tr key={log.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2 font-mono-num text-[#6E584B]">{toDateObj(log.createdAt).toLocaleString('en-PK')}</td>
                  <td className="py-2 font-semibold">{log.userName} ({log.userRole})</td>
                  <td className="py-2 font-mono-num">{log.action}</td>
                  <td className="py-2 text-[#6E584B]">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
