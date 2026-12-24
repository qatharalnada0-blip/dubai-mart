package com.dubaimart.pos;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.IOException;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "ThermalPrinter",
    permissions = {
        @Permission(
            alias = "bluetoothConnect",
            strings = { Manifest.permission.BLUETOOTH_CONNECT }
        )
    }
)
public class ThermalPrinterPlugin extends Plugin {

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final String ACTION_USB_PERMISSION = "com.dubaimart.pos.USB_PERMISSION";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        return getPermissionState("bluetoothConnect") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void checkBluetoothPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasBluetoothConnectPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void listBluetoothPrinters(PluginCall call) {
        if (!hasBluetoothConnectPermission()) {
            requestPermissionForAlias("bluetoothConnect", call, "bluetoothPermissionCallbackForList");
            return;
        }
        performListBluetooth(call);
    }

    @PermissionCallback
    private void bluetoothPermissionCallbackForList(PluginCall call) {
        if (hasBluetoothConnectPermission()) {
            performListBluetooth(call);
        } else {
            call.reject("Nearby devices (Bluetooth) permission is required to list paired thermal printers.");
        }
    }

    @SuppressLint("MissingPermission")
    private void performListBluetooth(PluginCall call) {
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = bm != null ? bm.getAdapter() : BluetoothAdapter.getDefaultAdapter();
        if (adapter == null) {
            call.reject("Bluetooth is not supported on this device.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Please turn on Bluetooth and pair your thermal printer first.");
            return;
        }

        JSArray devices = new JSArray();
        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        if (bonded != null) {
            for (BluetoothDevice device : bonded) {
                JSObject obj = new JSObject();
                String name = device.getName();
                obj.put("name", name != null ? name : "Bluetooth Device");
                obj.put("address", device.getAddress());
                devices.put(obj);
            }
        }

        JSObject ret = new JSObject();
        ret.put("devices", devices);
        call.resolve(ret);
    }

    @PluginMethod
    public void printBluetooth(PluginCall call) {
        String address = call.getString("address");
        String dataBase64 = call.getString("dataBase64");

        if (address == null || address.trim().isEmpty()) {
            call.reject("Missing Bluetooth printer MAC address.");
            return;
        }
        if (dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Missing ESC/POS receipt data.");
            return;
        }

        if (!hasBluetoothConnectPermission()) {
            requestPermissionForAlias("bluetoothConnect", call, "bluetoothPermissionCallbackForPrint");
            return;
        }

        performPrintBluetooth(call, address.trim(), dataBase64);
    }

    @PermissionCallback
    private void bluetoothPermissionCallbackForPrint(PluginCall call) {
        if (hasBluetoothConnectPermission()) {
            String address = call.getString("address", "").trim();
            String dataBase64 = call.getString("dataBase64", "");
            performPrintBluetooth(call, address, dataBase64);
        } else {
            call.reject("Nearby devices (Bluetooth) permission is required to print.");
        }
    }

    @SuppressLint("MissingPermission")
    private void performPrintBluetooth(PluginCall call, String address, String dataBase64) {
        byte[] bytes;
        try {
            bytes = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid ESC/POS receipt encoding.");
            return;
        }

        executor.execute(() -> {
            BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = bm != null ? bm.getAdapter() : BluetoothAdapter.getDefaultAdapter();
            if (adapter == null || !adapter.isEnabled()) {
                call.reject("Bluetooth is turned off or unavailable.");
                return;
            }

            BluetoothDevice device;
            try {
                device = adapter.getRemoteDevice(address);
            } catch (IllegalArgumentException e) {
                call.reject("Invalid Bluetooth printer address.");
                return;
            }

            BluetoothSocket socket = null;
            OutputStream os = null;
            try {
                adapter.cancelDiscovery();
                socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();
                os = socket.getOutputStream();

                int chunkSize = 1024;
                for (int offset = 0; offset < bytes.length; offset += chunkSize) {
                    int length = Math.min(chunkSize, bytes.length - offset);
                    os.write(bytes, offset, length);
                    os.flush();
                }

                try {
                    Thread.sleep(250);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }

                JSObject ret = new JSObject();
                ret.put("printed", true);
                call.resolve(ret);
            } catch (IOException | SecurityException e) {
                call.reject("Could not print to Bluetooth printer: " + e.getMessage());
            } finally {
                if (os != null) {
                    try { os.close(); } catch (IOException ignored) {}
                }
                if (socket != null) {
                    try { socket.close(); } catch (IOException ignored) {}
                }
            }
        });
    }

    @PluginMethod
    public void listUsbPrinters(PluginCall call) {
        UsbManager usbManager = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        if (usbManager == null) {
            call.reject("USB Host service is unavailable on this device.");
            return;
        }

        HashMap<String, UsbDevice> map = usbManager.getDeviceList();
        JSArray devices = new JSArray();
        for (UsbDevice device : map.values()) {
            JSObject obj = new JSObject();
            obj.put("deviceId", device.getDeviceId());
            obj.put("deviceName", device.getDeviceName());
            String product = device.getProductName();
            obj.put("productName", product != null ? product : "USB Printer");
            obj.put("vendorId", device.getVendorId());
            obj.put("productId", device.getProductId());
            devices.put(obj);
        }

        JSObject ret = new JSObject();
        ret.put("devices", devices);
        call.resolve(ret);
    }

    @PluginMethod
    public void printUsb(PluginCall call) {
        String deviceName = call.getString("deviceName");
        String dataBase64 = call.getString("dataBase64");

        if (deviceName == null || deviceName.trim().isEmpty()) {
            call.reject("Missing USB device name.");
            return;
        }
        if (dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Missing ESC/POS receipt data.");
            return;
        }

        byte[] bytes;
        try {
            bytes = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid ESC/POS receipt encoding.");
            return;
        }

        UsbManager usbManager = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        if (usbManager == null) {
            call.reject("USB Host service is unavailable.");
            return;
        }

        UsbDevice target = usbManager.getDeviceList().get(deviceName);
        if (target == null) {
            call.reject("Selected USB printer is disconnected. Please reconnect and scan again.");
            return;
        }

        if (usbManager.hasPermission(target)) {
            writeUsbData(call, usbManager, target, bytes);
            return;
        }

        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!ACTION_USB_PERMISSION.equals(intent.getAction())) return;
                try {
                    context.unregisterReceiver(this);
                } catch (IllegalArgumentException ignored) {}

                boolean granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false);
                if (granted) {
                    writeUsbData(call, usbManager, target, bytes);
                } else {
                    call.reject("USB printer permission was denied.");
                }
            }
        };

        IntentFilter filter = new IntentFilter(ACTION_USB_PERMISSION);
        ContextCompat.registerReceiver(getContext(), receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);

        Intent permissionIntent = new Intent(ACTION_USB_PERMISSION);
        permissionIntent.setPackage(getContext().getPackageName());
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getBroadcast(getContext(), 0, permissionIntent, flags);
        usbManager.requestPermission(target, pendingIntent);
    }

    private void writeUsbData(PluginCall call, UsbManager usbManager, UsbDevice device, byte[] bytes) {
        executor.execute(() -> {
            UsbInterface selectedInterface = null;
            UsbEndpoint outEndpoint = null;

            for (int i = 0; i < device.getInterfaceCount(); i++) {
                UsbInterface intf = device.getInterface(i);
                for (int e = 0; e < intf.getEndpointCount(); e++) {
                    UsbEndpoint ep = intf.getEndpoint(e);
                    if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK
                        && ep.getDirection() == UsbConstants.USB_DIR_OUT) {
                        selectedInterface = intf;
                        outEndpoint = ep;
                        break;
                    }
                }
                if (outEndpoint != null) break;
            }

            if (selectedInterface == null || outEndpoint == null) {
                call.reject("No writable USB bulk printer endpoint found on selected device.");
                return;
            }

            UsbDeviceConnection conn = usbManager.openDevice(device);
            if (conn == null) {
                call.reject("Failed to open USB printer connection.");
                return;
            }

            try {
                if (!conn.claimInterface(selectedInterface, true)) {
                    call.reject("Failed to claim USB printer interface.");
                    return;
                }

                int chunkSize = 1024;
                for (int offset = 0; offset < bytes.length; offset += chunkSize) {
                    int length = Math.min(chunkSize, bytes.length - offset);
                    byte[] chunk = new byte[length];
                    System.arraycopy(bytes, offset, chunk, 0, length);
                    int written = conn.bulkTransfer(outEndpoint, chunk, length, 5000);
                    if (written < 0) {
                        call.reject("USB print transfer failed.");
                        return;
                    }
                }

                JSObject ret = new JSObject();
                ret.put("printed", true);
                call.resolve(ret);
            } finally {
                try { conn.releaseInterface(selectedInterface); } catch (Exception ignored) {}
                conn.close();
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
