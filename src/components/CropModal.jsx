import React, { useState, useEffect, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import { X, RotateCw, Check, Scissors, RotateCcw, Move, Sparkles, Wand2, Loader2, Undo2 } from 'lucide-react';
import { removeImageBackground, blobToImage } from '../utils/backgroundRemoval';

function createImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', (error) => reject(error));
    image.setAttribute('crossOrigin', 'anonymous');
    image.src = url;
  });
}

function getRadianAngle(degreeValue) {
  return (degreeValue * Math.PI) / 180;
}

function rotateSize(width, height, rotation) {
  const rotRad = getRadianAngle(rotation);
  return {
    width: Math.abs(Math.cos(rotRad) * width) + Math.abs(Math.sin(rotRad) * height),
    height: Math.abs(Math.sin(rotRad) * width) + Math.abs(Math.cos(rotRad) * height)
  };
}

/**
 * Crops & rotates an image into a crisp 1200x1200 transparent PNG canvas
 */
async function getCroppedImg(imageSrc, pixelCrop, rotation = 0) {
  const image = await createImage(imageSrc);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  const rotRad = getRadianAngle(rotation);
  const { width: bBoxWidth, height: bBoxHeight } = rotateSize(image.width, image.height, rotation);

  canvas.width = bBoxWidth;
  canvas.height = bBoxHeight;

  ctx.translate(bBoxWidth / 2, bBoxHeight / 2);
  ctx.rotate(rotRad);
  ctx.translate(-image.width / 2, -image.height / 2);
  ctx.drawImage(image, 0, 0);

  const outputCanvas = document.createElement('canvas');
  const targetSize = 1200;
  outputCanvas.width = targetSize;
  outputCanvas.height = targetSize;
  const outCtx = outputCanvas.getContext('2d');

  outCtx.clearRect(0, 0, targetSize, targetSize);
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(
    canvas,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    targetSize,
    targetSize
  );

  const dataUrl = outputCanvas.toDataURL('image/png', 1.0);
  const croppedImg = await createImage(dataUrl);
  return { croppedImg, dataUrl };
}

export function CropModal({
  isOpen,
  onClose,
  slotIndex,
  badgeState,
  template,
  onApplyCrop
}) {
  const [imageSrc, setImageSrc] = useState('');
  const [originalSrcBackup, setOriginalSrcBackup] = useState(null);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [bgStatus, setBgStatus] = useState('');
  const [cropTarget, setCropTarget] = useState('face'); // 'face' = groene lijn, 'bleed' = rode snijlijn
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);

  const faceRatioPercent = Math.round((template.faceDiameterMm / template.cutDiameterMm) * 100);

  useEffect(() => {
    if (isOpen && badgeState?.image?.src) {
      setImageSrc(badgeState.image.src);
      setOriginalSrcBackup(null);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setRotation(0);
    }
  }, [isOpen, badgeState]);

  const onCropComplete = useCallback((_, croppedPixels) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  if (!isOpen || !badgeState?.image) return null;

  const handleReset = () => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
  };

  const handleRotate = (deg) => {
    setRotation((prev) => (prev + deg + 360) % 360);
  };

  const handleRemoveBg = async () => {
    if (!imageSrc || isRemovingBg) return;
    try {
      setIsRemovingBg(true);
      setBgStatus('AI model voorbereiden...');
      setOriginalSrcBackup(imageSrc);

      const blob = await removeImageBackground(imageSrc, (prog) => {
        setBgStatus(prog.label || 'Verwerken...');
      });

      const { dataUrl } = await blobToImage(blob);
      setImageSrc(dataUrl);
      setBgStatus('');
      setIsRemovingBg(false);
    } catch (err) {
      console.error('Achtergrond verwijderen mislukt:', err);
      const msg = err?.message || 'Onbekende fout';
      alert(`Achtergrond verwijderen kon niet voltooid worden: ${msg}`);
      setBgStatus('');
      setIsRemovingBg(false);
    }
  };

  const handleUndoBg = () => {
    if (!originalSrcBackup) return;
    setImageSrc(originalSrcBackup);
    setOriginalSrcBackup(null);
  };

  const handleApply = async () => {
    if (!croppedAreaPixels || !imageSrc) return;
    try {
      const { croppedImg, dataUrl } = await getCroppedImg(imageSrc, croppedAreaPixels, rotation);
      onApplyCrop(croppedImg, dataUrl, cropTarget);
    } catch (err) {
      console.error('Crop mislukt:', err);
      alert('Bijsnijden is mislukt. Probeer het opnieuw.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 animate-fadeIn">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[96vh] sm:max-h-[92vh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                {slotIndex !== null && slotIndex !== undefined ? `Button #${slotIndex + 1} — ` : ''}Direct Bijsnijden op {template.faceDiameterMm} mm
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                De pincirkel blijft vast staan — sleep &amp; zoom de foto om hem passend te maken.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Target Selector Bar */}
        <div className="bg-slate-950/80 px-4 py-2 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-medium">Bijsnijden voor:</span>
            <button
              onClick={() => setCropTarget('face')}
              className={`px-2.5 py-1 rounded-md font-semibold transition flex items-center gap-1.5 ${
                cropTarget === 'face'
                  ? 'bg-emerald-500 text-white shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title={`Foto passend maken op het zichtbare oppervlak van ${template.faceDiameterMm} mm`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-300"></span>
              <span>Groene Lijn ({template.faceDiameterMm}mm)</span>
            </button>
            <button
              onClick={() => setCropTarget('bleed')}
              className={`px-2.5 py-1 rounded-md font-semibold transition flex items-center gap-1.5 ${
                cropTarget === 'bleed'
                  ? 'bg-rose-500 text-white shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title={`Foto vult door tot aan de buitenste ${template.cutDiameterMm} mm stanslijn`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-300"></span>
              <span>Rode Snijlijn ({template.cutDiameterMm}mm)</span>
            </button>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            {cropTarget === 'face'
              ? `Maximale afbeelding op je ${template.faceDiameterMm}mm pin!`
              : `Afbeelding vult volledige ${template.cutDiameterMm}mm stans.`}
          </span>
        </div>

        {/* Crop Canvas Area */}
        <div className="relative bg-slate-950 flex-1 min-h-[300px] sm:min-h-[420px] flex items-center justify-center overflow-hidden">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            minZoom={0.5}
            maxZoom={4}
            aspect={1}
            cropShape="round"
            showGrid={false}
            restrictPosition={false}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onRotationChange={setRotation}
            onCropComplete={onCropComplete}
            style={{
              cropAreaStyle: {
                border: cropTarget === 'face' ? '2px dashed #10b981' : '2px dashed #f43f5e',
                boxShadow: '0 0 0 9999em rgba(2, 6, 23, 0.72)'
              }
            }}
          />

          {/* Overlay Visual Indicator */}
          <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-col gap-1">
            {cropTarget === 'face' ? (
              <div className="bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 text-[10px] px-2.5 py-1 rounded-full flex items-center gap-1.5 backdrop-blur-sm shadow">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>Groene zichtlijn: <strong>{template.faceDiameterMm} mm</strong> ({faceRatioPercent}%)</span>
              </div>
            ) : (
              <div className="bg-rose-950/90 border border-rose-500/50 text-rose-300 text-[10px] px-2.5 py-1 rounded-full flex items-center gap-1.5 backdrop-blur-sm shadow">
                <span className="w-2 h-2 rounded-full bg-rose-400"></span>
                <span>Rode snijlijn: <strong>{template.cutDiameterMm} mm</strong></span>
              </div>
            )}
          </div>
        </div>

        {/* Zoom & Rotate Controls Bar */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-[200px]">
            <span className="text-[11px] font-semibold text-slate-300 whitespace-nowrap flex items-center gap-1">
              <Move className="w-3.5 h-3.5 text-emerald-400" />
              Foto Grootte:
            </span>
            <button
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
              className="w-7 h-7 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm flex items-center justify-center border border-slate-700"
              title="Foto verkleinen"
            >
              −
            </button>
            <input
              type="range"
              min="0.5"
              max="4"
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="flex-1 accent-emerald-500 cursor-pointer"
            />
            <button
              onClick={() => setZoom((z) => Math.min(4, +(z + 0.15).toFixed(2)))}
              className="w-7 h-7 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm flex items-center justify-center border border-slate-700"
              title="Foto vergroten"
            >
              +
            </button>
            <span className="text-xs font-mono text-emerald-400 font-bold w-11 text-right">
              {Math.round(zoom * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleRotate(-90)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition border border-slate-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>-90°</span>
            </button>
            <button
              onClick={() => handleRotate(90)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition border border-slate-700"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>+90°</span>
            </button>
            <button
              onClick={handleReset}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-medium transition"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 bg-slate-950/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={handleRemoveBg}
              disabled={isRemovingBg}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold transition border border-indigo-400/30 shadow-sm"
              title="Verwijder de achtergrond automatisch in je browser (100% gratis)"
            >
              {isRemovingBg ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{bgStatus || 'Bezig...'}</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Achtergrond verwijderen</span>
                </>
              )}
            </button>

            {originalSrcBackup && !isRemovingBg && (
              <button
                onClick={handleUndoBg}
                className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition border border-slate-700"
                title="Originele foto herstellen"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Herstel</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
            >
              Annuleren
            </button>
            <button
              onClick={handleApply}
              disabled={isRemovingBg}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-emerald-500/20 transition"
            >
              <Check className="w-4 h-4" />
              <span>Toepassen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
