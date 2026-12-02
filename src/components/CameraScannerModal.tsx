import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CameraOff, CheckCircle2, Search, SwitchCamera } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { Modal } from './ui/Modal';

export interface ScanResolveResult {
  found: boolean;
  type: string;
  route: string;
  record: Record<string, unknown>;
}

interface CameraScannerModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  onProductOrRecordFound: (result: ScanResolveResult) => void;
}

export function CameraScannerModal({
  open,
  onClose,
  title = 'Camera Barcode & QR Scanner',
  onProductOrRecordFound,
}: CameraScannerModalProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [resolving, setResolving] = useState(false);

  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // ignore cleanup error
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const resolveScannedCode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || resolving) return;
      setResolving(true);
      setCameraError('');
      try {
        const res = await apiRequest<ScanResolveResult>(`/scanner/resolve?code=${encodeURIComponent(code)}`);
        setStatusMessage(`Matched ${res.type.replace('_', ' ')}: ${code}`);
        await stopCamera();
        onProductOrRecordFound(res);
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : `Unknown code: ${code}`);
      } finally {
        setResolving(false);
      }
    },
    [onProductOrRecordFound, resolving, stopCamera]
  );

  const startCamera = useCallback(
    async (camId?: string) => {
      setCameraError('');
      setStatusMessage('');
      await stopCamera();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera API unavailable in this browser/context. Use HTTPS or manual code entry below.');
        return;
      }

      try {
        const available = await Html5Qrcode.getCameras();
        if (!available || available.length === 0) {
          setCameraError('No webcam or mobile camera detected. Enter barcode/SKU manually below.');
          return;
        }
        setCameras(available);
        const rearCam = available.find((c) => /back|rear|environment/i.test(c.label));
        const targetId = camId || selectedCameraId || rearCam?.id || available[0].id;
        setSelectedCameraId(targetId);

        const scanner = new Html5Qrcode('erp-camera-qr-reader', {
          verbose: false,
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.CODE_39,
          ],
        });
        scannerRef.current = scanner;

        await scanner.start(
          targetId,
          { fps: 10, qrbox: { width: 240, height: 150 } },
          (decodedText) => {
            void resolveScannedCode(decodedText);
          },
          () => {
            // frame scan miss is normal
          }
        );
        setCameraActive(true);
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? `Camera permission or device error: ${err.message}. You can enter codes manually below.`
            : 'Unable to access camera. Please allow camera permission or enter code manually.'
        );
      }
    },
    [resolveScannedCode, selectedCameraId, stopCamera]
  );

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => {
        void startCamera();
      }, 150);
      return () => {
        window.clearTimeout(timer);
        void stopCamera();
      };
    } else {
      void stopCamera();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void resolveScannedCode(manualCode);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        void stopCamera();
        onClose();
      }}
      title={title}
      description="Scan a QR code, Code 128, or EAN-13 barcode with your rear camera/webcam, or enter a product code manually."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Camera Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {cameras.length > 0 && (
              <div className="flex items-center gap-1.5">
                <SwitchCamera className="h-4 w-4 text-[var(--muted-foreground)]" />
                <select
                  aria-label="Select camera"
                  value={selectedCameraId}
                  onChange={(e) => {
                    setSelectedCameraId(e.target.value);
                    void startCamera(e.target.value);
                  }}
                  className="h-9 rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                >
                  {cameras.map((c, idx) => (
                    <option key={c.id} value={c.id}>
                      {c.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-medium hover:bg-[var(--accent)]"
          >
            {cameraActive ? (
              <>
                <CameraOff className="h-3.5 w-3.5 text-rose-600" />
                Pause Camera
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5 text-[var(--primary)]" />
                Start Camera
              </>
            )}
          </button>
        </div>

        {/* Live Video Preview Container */}
        <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-slate-950/95 min-h-[240px] flex items-center justify-center relative">
          <div id="erp-camera-qr-reader" className="w-full" />
          {!cameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white/80">
              <Camera className="mb-2 h-8 w-8 opacity-75" />
              <div className="text-xs font-medium">
                {cameraError ? 'Camera Standby' : 'Initializing Camera Stream...'}
              </div>
            </div>
          )}
        </div>

        {statusMessage && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {cameraError && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800">
            {cameraError}
          </div>
        )}

        {/* Manual Code / SKU / Barcode Fallback */}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2 border-t border-[var(--border)] pt-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Manual fallback: enter PRD-1001, 8901234500018, BK-2026-301, INV-2026-901..."
              className="h-10 w-full rounded-xl border border-[var(--input)] bg-white pl-9 pr-3 text-xs focus:border-[var(--ring)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!manualCode.trim() || resolving}
            className="h-10 rounded-xl bg-[var(--primary)] px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {resolving ? 'Lookup...' : 'Lookup Code'}
          </button>
        </form>
      </div>
    </Modal>
  );
}
