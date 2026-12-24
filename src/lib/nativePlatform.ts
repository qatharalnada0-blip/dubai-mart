import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export interface BluetoothPrinterDevice {
  name: string;
  address: string;
}

export interface UsbPrinterDevice {
  deviceId: number;
  deviceName: string;
  productName: string;
  vendorId: number;
  productId: number;
}

export interface SavedPrinterConfig {
  type: 'bluetooth' | 'usb' | 'system';
  address?: string;
  deviceName?: string;
  displayName: string;
  paperSize: '58mm' | '80mm';
}

interface ThermalPrinterPluginInterface {
  checkBluetoothPermission(): Promise<{ granted: boolean }>;
  listBluetoothPrinters(): Promise<{ devices: BluetoothPrinterDevice[] }>;
  printBluetooth(options: { address: string; dataBase64: string }): Promise<{ printed: boolean }>;
  listUsbPrinters(): Promise<{ devices: UsbPrinterDevice[] }>;
  printUsb(options: { deviceName: string; dataBase64: string }): Promise<{ printed: boolean }>;
}

const ThermalPrinterNative = registerPlugin<ThermalPrinterPluginInterface>('ThermalPrinter');

const PRINTER_PREF_KEY = 'dm_pos_saved_printer_v1';

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function initializeNativeShell(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: '#24140E' });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // Ignore status bar customization failures on older devices/emulators
  }
}

export async function hideNativeSplash(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await SplashScreen.hide();
  } catch {
    // Splash screen already hidden
  }
}

export async function addBackButtonListener(handler: () => void): Promise<PluginListenerHandle | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await CapApp.addListener('backButton', handler);
  } catch {
    return null;
  }
}

export async function exitNativeApp(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await CapApp.exitApp();
  } catch {
    // Ignored
  }
}

export async function getInitialOnlineStatus(): Promise<boolean> {
  if (!isNativePlatform()) {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
  try {
    const status = await Network.getStatus();
    return status.connected;
  } catch {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
}

export async function addNetworkStatusListener(
  onChange: (connected: boolean) => void
): Promise<PluginListenerHandle | null> {
  if (!isNativePlatform()) return null;
  try {
    return await Network.addListener('networkStatusChange', (status) => {
      onChange(status.connected);
    });
  } catch {
    return null;
  }
}

export async function savePreferredPrinter(config: SavedPrinterConfig): Promise<void> {
  const payload = JSON.stringify(config);
  if (isNativePlatform()) {
    await Preferences.set({ key: PRINTER_PREF_KEY, value: payload });
    return;
  }
  try {
    window.localStorage.setItem(PRINTER_PREF_KEY, payload);
  } catch {
    // Ignore storage quota errors on web
  }
}

export async function loadPreferredPrinter(): Promise<SavedPrinterConfig | null> {
  try {
    let raw: string | null = null;
    if (isNativePlatform()) {
      const res = await Preferences.get({ key: PRINTER_PREF_KEY });
      raw = res.value;
    } else {
      raw = window.localStorage.getItem(PRINTER_PREF_KEY);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPrinterConfig;
    if (parsed && (parsed.type === 'bluetooth' || parsed.type === 'usb' || parsed.type === 'system')) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearPreferredPrinter(): Promise<void> {
  if (isNativePlatform()) {
    await Preferences.remove({ key: PRINTER_PREF_KEY });
    return;
  }
  try {
    window.localStorage.removeItem(PRINTER_PREF_KEY);
  } catch {
    // Ignored
  }
}

export async function checkNativeBluetoothPermission(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const res = await ThermalPrinterNative.checkBluetoothPermission();
  return res.granted;
}

export async function listNativeBluetoothPrinters(): Promise<BluetoothPrinterDevice[]> {
  if (!isNativeAndroid()) {
    throw new Error('Bluetooth thermal printer discovery is available in the Dubai Mart POS Android app.');
  }
  const res = await ThermalPrinterNative.listBluetoothPrinters();
  return res.devices || [];
}

export async function printViaNativeBluetooth(address: string, dataBase64: string): Promise<void> {
  if (!isNativeAndroid()) {
    throw new Error('Direct Bluetooth printing is only available in the Android app.');
  }
  await ThermalPrinterNative.printBluetooth({ address, dataBase64 });
}

export async function listNativeUsbPrinters(): Promise<UsbPrinterDevice[]> {
  if (!isNativeAndroid()) {
    throw new Error('USB OTG printer discovery is available in the Dubai Mart POS Android app.');
  }
  const res = await ThermalPrinterNative.listUsbPrinters();
  return res.devices || [];
}

export async function printViaNativeUsb(deviceName: string, dataBase64: string): Promise<void> {
  if (!isNativeAndroid()) {
    throw new Error('Direct USB printing is only available in the Android app.');
  }
  await ThermalPrinterNative.printUsb({ deviceName, dataBase64 });
}
