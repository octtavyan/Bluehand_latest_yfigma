import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router';
import {
  Upload,
  X,
  ShoppingCart,
  Check,
  ZoomIn,
  ZoomOut,
  Move,
  Loader2,
  Plus,
  Minus,
  ShieldCheck,
  ArrowRight,
  RotateCcw,
  ImagePlus,
  Ruler,
} from 'lucide-react';
import { PageHero } from '../components/PageHero';
import { useCart } from '../context/CartContext';
import { useSizes } from '../hooks/useSizes';
import { PersonalizationData } from '../types';
import { toast } from 'sonner@2.0.3';
import { cloudinaryService } from '../services/cloudinaryService';
import { useSeo } from '../hooks/useSeo';

type Step = 'upload-photo' | 'configure';

interface ImageConfig {
  orientation: 'portrait' | 'landscape';
  selectedSize: string;
  imageScale: number;
  imagePosition: { x: number; y: number };
  croppedImage: string;
}

const STEPS: { id: Step; label: string; number: number }[] = [
  { id: 'upload-photo', label: 'Fotografii', number: 1 },
  { id: 'configure', label: 'Configurare', number: 2 },
];

const formatPrice = (value: number) => `${Number(value.toFixed(2))} lei`;

export const PersonalizedCanvasPage: React.FC = () => {
  useSeo({
    title: 'Tablou Canvas din Poza Ta – Configurator',
    description: 'Încarcă fotografia ta și vezi cum arată pe canvas. Alege dimensiunea, orientarea și rama, apoi comandă online. Ideal pentru cadouri, amintiri de familie și decor.',
    path: '/configureaza-tablou',
  });
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const [currentStep, setCurrentStep] = useState<Step>('upload-photo');
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [currentImageIndex, setCurrentImageIndex] = useState<number>(0);
  const [imageConfigs, setImageConfigs] = useState<ImageConfig[]>([]);

  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [selectedSize, setSelectedSize] = useState<string>('30×40 cm');
  const [imageScale, setImageScale] = useState<number>(1);
  const [imagePosition, setImagePosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const cropFrameRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });
  const [imgRatio, setImgRatio] = useState<number>(1);

  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [sizeChosen, setSizeChosen] = useState(false);
  const [sizeDrawerOpen, setSizeDrawerOpen] = useState(false);
  const [showSizeTip, setShowSizeTip] = useState(false);
  const [lowQualityUrls, setLowQualityUrls] = useState<Set<string>>(new Set());
  const [qualityTip, setQualityTip] = useState<'ok' | 'low' | null>(null);
  const qualityShownRef = useRef<Set<string>>(new Set());

  const { sizeOptions: managedSizes } = useSizes();

  const availableSizes = managedSizes.map(size => ({
    size: `${size.width}×${size.height} cm`,
    width: size.width,
    height: size.height,
    price: size.finalPrice,
    originalPrice: size.price,
    discount: size.discount,
    aspectRatio: size.width / size.height,
  }));

  const createPreviewImage = (imageUrl: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSize = 800;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxSize) {
            height = (height * maxSize) / width;
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = (width * maxSize) / height;
            height = maxSize;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = imageUrl;
    });
  };

  const createOptimizedOriginal = (imageUrl: string): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDimension = 4096;
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = (height * maxDimension) / width;
            width = maxDimension;
          } else {
            width = (width * maxDimension) / height;
            height = maxDimension;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        let quality = 0.92;
        const tryCompress = () => {
          canvas.toBlob((blob) => {
            if (!blob) {
              reject(new Error('Failed to create blob'));
              return;
            }

            const sizeMB = blob.size / (1024 * 1024);

            if (sizeMB < 10) {
              resolve(blob);
            } else if (quality > 0.5) {
              quality -= 0.1;
              tryCompress();
            } else {
              reject(new Error('Image too large even after compression'));
            }
          }, 'image/jpeg', quality);
        };

        tryCompress();
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = imageUrl;
    });
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files) return;

    setIsUploading(true);

    try {
      const isConfigured = await cloudinaryService.isConfigured();

      if (!isConfigured) {
        toast.error('Cloudinary nu este configurat. Contactează administratorul.');
        setIsUploading(false);
        return;
      }

      const uploadPromises: Promise<void>[] = [];
      const errors: string[] = [];
      let successCount = 0;

      for (const file of Array.from(files)) {
        const uploadPromise = (async () => {
          try {
            const reader = new FileReader();
            const dataUrlPromise = new Promise<string>((resolve) => {
              reader.onload = (e) => {
                if (e.target?.result) {
                  resolve(e.target.result as string);
                }
              };
              reader.readAsDataURL(file);
            });

            const dataUrl = await dataUrlPromise;
            const dims = await new Promise<{ w: number; h: number }>((resolve) => {
              const probe = new Image();
              probe.onload = () => resolve({ w: probe.naturalWidth, h: probe.naturalHeight });
              probe.onerror = () => resolve({ w: 0, h: 0 });
              probe.src = dataUrl;
            });
            const optimizedBlob = await createOptimizedOriginal(dataUrl);
            const optimizedFile = new File([optimizedBlob], file.name, { type: 'image/jpeg' });
            const cloudinaryUrl = await cloudinaryService.uploadImage(optimizedFile, 'personalized-orders');
            const previewImage = await createPreviewImage(dataUrl);

            if (dims.w > 0 && (Math.min(dims.w, dims.h) < 1000 || dims.w * dims.h < 1_000_000)) {
              setLowQualityUrls(prev => new Set(prev).add(cloudinaryUrl));
            }
            setUploadedImages(prev => [...prev, cloudinaryUrl]);
            setPreviewImages(prev => [...prev, previewImage]);
            successCount++;
          } catch (error) {
            console.error('Upload error:', error);
            errors.push(file.name);
          }
        })();

        uploadPromises.push(uploadPromise);
      }

      await Promise.all(uploadPromises);

      if (errors.length > 0 && successCount > 0) {
        toast.warning('Încărcare Parțială', {
          description: `${successCount} ${successCount === 1 ? 'fotografie încărcată' : 'fotografii încărcate'} cu succes. ${errors.length} ${errors.length === 1 ? 'eșuată' : 'eșuate'}: ${errors.slice(0, 3).join(', ')}${errors.length > 3 ? '...' : ''}`,
          duration: 4000,
        });
      } else if (errors.length > 0) {
        toast.error('Eroare la Încărcare', {
          description: `Fotografii eșuate: ${errors.slice(0, 3).join(', ')}${errors.length > 3 ? ` și încă ${errors.length - 3}` : ''}`,
          duration: 4000,
        });
      }

      if (successCount > 0) {
        setTimeout(() => {
          setCurrentStep('configure');
          setCurrentImageIndex(0);
        }, 1000);
      }
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('Eroare la încărcarea imaginilor');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileUpload(e.dataTransfer.files);
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setUploadedImages(prev => prev.filter((_, index) => index !== indexToRemove));
    setPreviewImages(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const clampScale = (v: number) => Math.min(3, Math.max(0.5, v));
  const handleZoomIn = () => setImageScale(prev => clampScale(Number((prev + 0.1).toFixed(2))));
  const handleZoomOut = () => setImageScale(prev => clampScale(Number((prev - 0.1).toFixed(2))));

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsDraggingImage(true);
    setDragStart({ x: e.clientX - imagePosition.x, y: e.clientY - imagePosition.y });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isDraggingImage) {
      setImagePosition({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    }
  };

  const handlePointerUp = () => setIsDraggingImage(false);

  const handleSizeChange = (size: string) => {
    setSelectedSize(size);
    setSizeChosen(true);
    setSizeDrawerOpen(false);
    setImagePosition({ x: 0, y: 0 });
  };

  const handleOrientationChange = (value: 'portrait' | 'landscape') => {
    if (value === orientation) return;
    setOrientation(value);
    setImagePosition({ x: 0, y: 0 });
  };

  const getCurrentAspectRatio = () => {
    const sizeData = availableSizes.find(s => s.size === selectedSize);
    return sizeData?.aspectRatio || 0.75;
  };

  const getOrientedAspectRatio = () => {
    const baseRatio = getCurrentAspectRatio();
    return orientation === 'portrait' ? 1 / baseRatio : baseRatio;
  };

  useEffect(() => {
    if (currentStep === 'configure' && imageConfigs[currentImageIndex]) {
      const config = imageConfigs[currentImageIndex];
      setOrientation(config.orientation);
      setSelectedSize(config.selectedSize);
      setImageScale(config.imageScale);
      setImagePosition(config.imagePosition);
      setSizeChosen(true);
    } else if (currentStep === 'configure') {
      setSizeChosen(false);
      setOrientation('portrait');
      setSelectedSize('30×40 cm');
      setImageScale(1);
      setImagePosition({ x: 0, y: 0 });
    }
  }, [currentImageIndex, currentStep]);

  // If the default size is not offered by the admin, fall back to the first active size
  const sizeKeys = availableSizes.map(s => s.size).join('|');
  useEffect(() => {
    if (availableSizes.length > 0 && !availableSizes.some(s => s.size === selectedSize)) {
      setSelectedSize(availableSizes[0].size);
    }
  }, [sizeKeys, selectedSize]);

  useEffect(() => {
    if (currentStep !== 'configure' || sizeChosen) return;
    try {
      if (sessionStorage.getItem('personalizate_size_tip_seen')) return;
      sessionStorage.setItem('personalizate_size_tip_seen', '1');
    } catch {
      /* storage unavailable */
    }
    setShowSizeTip(true);
  }, [currentStep, sizeChosen]);

  const currentUploadUrl = uploadedImages[currentImageIndex];
  useEffect(() => {
    if (currentStep !== 'configure' || !currentUploadUrl) return;
    if (qualityShownRef.current.has(currentUploadUrl)) return;
    qualityShownRef.current.add(currentUploadUrl);
    if (lowQualityUrls.has(currentUploadUrl)) {
      setQualityTip('low');
      return;
    }
    setQualityTip('ok');
    const t = window.setTimeout(() => setQualityTip(null), 5000);
    return () => window.clearTimeout(t);
  }, [currentStep, currentUploadUrl, lowQualityUrls]);

  useEffect(() => {
    if (sizeChosen) setShowSizeTip(false);
  }, [sizeChosen]);

  useEffect(() => {
    if (currentStep !== 'configure') return;
    const lock = () => {
      const on = window.innerWidth < 1024;
      document.documentElement.style.overflow = on ? 'hidden' : '';
      document.body.style.overflow = on ? 'hidden' : '';
      if (on) window.scrollTo(0, 0);
    };
    lock();
    window.addEventListener('resize', lock);
    return () => {
      window.removeEventListener('resize', lock);
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, [currentStep]);

  useEffect(() => {
    if (!sizeDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSizeDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [sizeDrawerOpen]);

  useLayoutEffect(() => {
    if (currentStep !== 'configure' || !stageRef.current) return;
    const el = stageRef.current;
    const measure = () => setStageBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [currentStep]);

  // Frame sized to fit the stage with the exact aspect ratio of the chosen canvas
  const frameRatio = 1 / getOrientedAspectRatio();
  const isCompact = typeof window !== 'undefined' && window.innerWidth < 1024;
  const pad = isCompact ? 20 : 56;
  const padRight = isCompact ? 20 : 80;
  const boxW = Math.max(0, stageBox.w - pad - padRight);
  const boxH = Math.max(0, stageBox.h - (isCompact ? 136 : pad * 2 + 56));
  const frameW = Math.min(boxW, boxH * frameRatio);
  const frameH = frameW / frameRatio;

  // Image is displayed "cover"-fitted inside the frame
  const imgW = imgRatio > frameRatio ? frameH * imgRatio : frameW;
  const imgH = imgRatio > frameRatio ? frameH : frameW / imgRatio;

  const cropImageFromFrame = async (
    imageUrl: string,
    cropWidth: number,
    cropHeight: number,
    imagePosition: { x: number; y: number },
    imageScale: number,
    imgDisplayWidth: number,
    imgDisplayHeight: number
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const imgWidth = img.naturalWidth;
        const imgHeight = img.naturalHeight;

        const canvas = document.createElement('canvas');
        canvas.width = cropWidth;
        canvas.height = cropHeight;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          reject(new Error('Failed to get canvas context'));
          return;
        }

        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, cropWidth, cropHeight);

        const scaleX = imgWidth / imgDisplayWidth;
        const scaleY = imgHeight / imgDisplayHeight;

        const sourceWidth = cropWidth * scaleX / imageScale;
        const sourceHeight = cropHeight * scaleY / imageScale;

        const sourceX = (imgWidth - sourceWidth) / 2 - (imagePosition.x * scaleX / imageScale);
        const sourceY = (imgHeight - sourceHeight) / 2 - (imagePosition.y * scaleY / imageScale);

        ctx.drawImage(img, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, cropWidth, cropHeight);

        resolve(canvas.toDataURL('image/jpeg', 0.95));
      };

      img.onerror = () => {
        reject(new Error('Failed to load image'));
      };

      img.crossOrigin = 'anonymous';
      img.src = imageUrl;
    });
  };

  const generateCroppedImage = async (): Promise<string> => {
    if (!uploadedImages[currentImageIndex] || !cropFrameRef.current || !imageRef.current) return '';

    const frameRect = cropFrameRef.current.getBoundingClientRect();

    return await cropImageFromFrame(
      uploadedImages[currentImageIndex],
      frameRect.width,
      frameRect.height,
      imagePosition,
      imageScale,
      imageRef.current.offsetWidth,
      imageRef.current.offsetHeight
    );
  };

  const handleContinueToConfigure = () => {
    if (uploadedImages.length > 0) {
      setCurrentStep('configure');
      setCurrentImageIndex(0);
    }
  };

  const handleSaveCurrentImage = async () => {
    if (!sizeChosen) return;
    const isLastImage = currentImageIndex >= uploadedImages.length - 1;

    if (isLastImage) {
      setIsAddingToCart(true);
    }

    try {
      const croppedImage = await generateCroppedImage();

      const config: ImageConfig = {
        orientation,
        selectedSize,
        imageScale,
        imagePosition,
        croppedImage,
      };

      const newConfigs = [...imageConfigs];
      newConfigs[currentImageIndex] = config;
      setImageConfigs(newConfigs);

      if (currentImageIndex < uploadedImages.length - 1) {
        setCurrentImageIndex(currentImageIndex + 1);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        await handleAddToCart(newConfigs);
      }
    } catch (error) {
      console.error('Error saving image:', error);
      setIsAddingToCart(false);
    }
  };

  const handleAddToCart = async (configs: ImageConfig[]) => {
    try {
      setIsAddingToCart(true);

      const loadingToast = toast.loading('Se procesează imaginile...', {
        description: 'Pregătim tablourile personalizate'
      });

      const uploadPromises = configs.map(async (config, index) => {
        try {
          const response = await fetch(config.croppedImage);
          const blob = await response.blob();

          const file = new File([blob], `cropped-image-${index}.jpg`, { type: 'image/jpeg' });
          const croppedUrl = await cloudinaryService.uploadImage(file, 'personalized-orders');

          return {
            config,
            originalUrl: uploadedImages[index],
            croppedUrl
          };
        } catch (error) {
          console.error(`Error uploading cropped image ${index}:`, error);
          throw error;
        }
      });

      const uploadedData = await Promise.all(uploadPromises);
      toast.dismiss(loadingToast);

      uploadedData.forEach(({ config, originalUrl, croppedUrl }, index) => {
        const customization: PersonalizationData = {
          modelId: 'custom-canvas',
          modelTitle: 'Tablou Personalizat',
          uploadedImages: [],
          croppedImage: '',
          originalImageUrl: originalUrl,
          croppedImageUrl: croppedUrl,
          selectedSize: config.selectedSize,
          price: availableSizes.find(size => size.size === config.selectedSize)?.price || 0,
          orientation: config.orientation,
        };

        addToCart(
          { id: `custom-${Date.now()}-${index}`, title: 'Tablou Personalizat', price: 0, image: croppedUrl, category: 'personalized' },
          1,
          config.selectedSize,
          undefined,
          undefined,
          customization,
          true
        );
      });

      toast.success('Succes!', {
        description: `${uploadedData.length} ${uploadedData.length === 1 ? 'tablou personalizat adăugat' : 'tablouri personalizate adăugate'} în coș`
      });

      setIsAddingToCart(false);
      navigate('/cart');
    } catch (error) {
      console.error('Failed to process images:', error);
      toast.error('Eroare la procesarea imaginilor', {
        description: 'Te rugăm să încerci din nou'
      });
      setIsAddingToCart(false);
    }
  };

  // ---------- derived UI values ----------
  const total = uploadedImages.length;
  const isLastImage = currentImageIndex >= total - 1;
  const selectedSizeData = availableSizes.find(s => s.size === selectedSize);
  const currentPrice = selectedSizeData?.price ?? 0;
  const savedTotal = imageConfigs.reduce((sum, c, i) => {
    if (!c || i === currentImageIndex) return sum;
    return sum + (availableSizes.find(s => s.size === c.selectedSize)?.price ?? 0);
  }, 0);
  const runningTotal = savedTotal + currentPrice;
  const stepIndex = STEPS.findIndex(s => s.id === currentStep);

  // ---------- reusable UI pieces ----------
  const renderSizeControl = (cols: 1 | 2) => availableSizes.length === 0 ? (
    <div className={`grid gap-2 ${cols === 2 ? 'grid-cols-2' : 'grid-cols-1'}`} aria-busy="true">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="h-[68px] rounded-xl bg-gray-100 animate-pulse" />
      ))}
    </div>
  ) : (
    <div role="radiogroup" aria-label="Dimensiune" className={`grid gap-2 ${cols === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {availableSizes.map(s => {
        const active = sizeChosen && s.size === selectedSize;
        const sw = orientation === 'portrait' ? Math.min(s.width, s.height) : Math.max(s.width, s.height);
        const sh = orientation === 'portrait' ? Math.max(s.width, s.height) : Math.min(s.width, s.height);
        const ratio = sw / sh;
        return (
          <button
            key={s.size}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => handleSizeChange(s.size)}
            className={`relative text-left rounded-xl border px-3 py-2.5 min-h-[68px] transition-all flex items-center gap-3 ${
              active
                ? 'border-[#6994FF] bg-[#6994FF]/[0.06] ring-1 ring-[#6994FF]'
                : 'border-gray-200 bg-white hover:border-gray-400'
            }`}
          >
            <span className="w-7 h-8 flex items-center justify-center flex-shrink-0">
              <span
                className={`block border-2 rounded-[2px] ${active ? 'border-[#6994FF] bg-[#6994FF]/20' : 'border-gray-300 bg-gray-50'}`}
                style={ratio < 1 ? { height: 28, width: Math.max(10, 28 * ratio) } : { width: 28, height: Math.max(10, 28 / ratio) }}
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-gray-900 leading-tight">
                {s.width}×{s.height} <span className="font-normal text-gray-500">cm</span>
              </span>
              <span className="flex items-baseline gap-1.5 mt-0.5">
                <span className={`text-sm font-medium ${active ? 'text-[#4a74e6]' : 'text-gray-700'}`}>{formatPrice(s.price)}</span>
                {s.discount > 0 && (
                  <span className="text-xs text-gray-400 line-through">{formatPrice(s.originalPrice)}</span>
                )}
              </span>
            </span>
            {active && (
              <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#6994FF] text-white flex items-center justify-center">
                <Check className="w-3 h-3" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const ctaLabel = isAddingToCart && isLastImage ? (
    <>
      <Loader2 className="w-5 h-5 animate-spin" />
      <span>Se încarcă...</span>
    </>
  ) : isLastImage ? (
    <>
      <ShoppingCart className="w-5 h-5" />
      <span>Adaugă în Coș ({formatPrice(currentPrice)})</span>
    </>
  ) : (
    <>
      <span>Salvează și Continuă</span>
      <ArrowRight className="w-5 h-5" />
    </>
  );

  const CtaButton = (
    <button
      type="button"
      onClick={handleSaveCurrentImage}
      disabled={isAddingToCart || availableSizes.length === 0 || !sizeChosen}
      className="w-full min-h-[52px] px-6 bg-[#6994FF] text-white rounded-xl hover:bg-[#5578DD] active:scale-[0.99] transition-all flex items-center justify-center gap-2 font-semibold shadow-lg shadow-[#6994FF]/25 disabled:opacity-70 disabled:cursor-not-allowed disabled:shadow-none disabled:bg-gray-300 disabled:text-gray-500"
    >
      {!sizeChosen && !isAddingToCart ? (
        <>
          <Ruler className="w-5 h-5" />
          <span>Alege o dimensiune pentru a continua</span>
        </>
      ) : (
        ctaLabel
      )}
    </button>
  );

  const MobileCta = (
    <button
      type="button"
      onClick={handleSaveCurrentImage}
      disabled={isAddingToCart || availableSizes.length === 0 || !sizeChosen}
      className="min-h-[52px] px-3 rounded-xl bg-[#6994FF] text-white font-semibold text-[15px] flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:bg-gray-200 disabled:text-gray-400"
    >
      {isAddingToCart && isLastImage ? (
        <>
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Se încarcă...</span>
        </>
      ) : isLastImage ? (
        <>
          <ShoppingCart className="w-5 h-5 flex-shrink-0" />
          <span className="leading-tight text-left">
            <span className="block text-sm font-semibold">Adaugă în Coș</span>
            <span className="block text-xs font-normal opacity-90 tabular-nums">({formatPrice(currentPrice)})</span>
          </span>
        </>
      ) : (
        <>
          <span>Continuă</span>
          <ArrowRight className="w-5 h-5" />
        </>
      )}
    </button>
  );

  const Filmstrip = total > 1 && (
    <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
      {previewImages.map((src, i) => {
        const done = !!imageConfigs[i] && i !== currentImageIndex;
        const current = i === currentImageIndex;
        return (
          <div
            key={i}
            className={`relative w-12 h-12 rounded-lg overflow-hidden flex-shrink-0 transition-all ${
              current ? 'ring-2 ring-[#6994FF] ring-offset-2' : done ? 'opacity-100' : 'opacity-50'
            }`}
          >
            <img src={src} alt={`Fotografia ${i + 1}`} className="w-full h-full object-cover" />
            {done && (
              <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                <Check className="w-5 h-5 text-white" />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <div className={currentStep === 'configure' ? 'max-lg:hidden' : ''}>
      <PageHero
        title="Tablou Personalizat"
        subtitle={
          currentStep === 'upload-photo'
            ? 'Încarcă fotografiile tale și transformă-le în tablouri canvas.'
            : 'Alege dimensiunea și orientarea, apoi încadrează fotografia.'
        }
        dense={currentStep === 'configure'}
      />
      </div>
      <div className={`max-w-[1800px] mx-auto px-4 sm:px-5 ${currentStep === 'configure' ? 'max-lg:px-0' : ''}`}>
        
        {/* ---------------- STEP 1: UPLOAD ---------------- */}
        {currentStep === 'upload-photo' && (
          <div className="max-w-3xl mx-auto py-4 lg:py-8 pb-28 lg:pb-8">
          <div className="min-w-0">
            {total === 0 ? (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`relative rounded-3xl border-2 border-dashed text-center transition-colors px-6 py-14 sm:py-20 ${
                  isDragging ? 'border-[#6994FF] bg-[#6994FF]/[0.06]' : 'border-gray-300 bg-gray-50/60'
                }`}
              >
                {isUploading && (
                  <div className="absolute inset-0 bg-white/90 flex flex-col items-center justify-center rounded-3xl z-10">
                    <Loader2 className="w-10 h-10 text-[#6994FF] animate-spin mb-4" />
                    <p className="text-gray-900 font-medium mb-1">Se încarcă fotografiile...</p>
                    <p className="text-sm text-gray-600">Verificăm calitatea imaginilor</p>
                  </div>
                )}
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white shadow-sm ring-1 ring-gray-200 flex items-center justify-center mx-auto mb-6">
                  <Upload className="w-8 h-8 sm:w-9 sm:h-9 text-[#6994FF]" />
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold text-gray-900 mb-2 hidden sm:block">Trage aici fotografia</h2>
                <h2 className="text-xl font-semibold text-gray-900 mb-2 sm:hidden">Alege fotografia</h2>
                <p className="text-gray-500 mb-7 hidden sm:block">sau</p>
                <label className="inline-flex items-center justify-center gap-2 min-h-[52px] px-8 bg-[#6994FF] text-white rounded-xl hover:bg-[#5578DD] transition-colors cursor-pointer font-semibold shadow-lg shadow-[#6994FF]/25 w-full sm:w-auto">
                  <ImagePlus className="w-5 h-5" />
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={(e) => handleFileUpload(e.target.files)}
                    className="hidden"
                    disabled={isUploading}
                  />
                  Încarcă o Imagine
                </label>
                <p className="text-sm text-gray-500 mt-6">
                  Format acceptat: JPG, PNG, HEIC. Mărime maximă: 10MB per fișier
                </p>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-gray-900">
                    Fotografii încărcate <span className="text-gray-400 font-normal">({total})</span>
                  </h2>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mb-6">
                  {uploadedImages.map((image, index) => (
                    <div key={index} className="relative aspect-square bg-gray-100 rounded-2xl overflow-hidden ring-1 ring-gray-200">
                      <img src={image} alt={`Fotografia ${index + 1}`} className="w-full h-full object-cover" />
                      <span className="absolute bottom-2 left-2 bg-white/90 text-gray-800 text-xs font-medium px-2 py-0.5 rounded-full">
                        {index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(index)}
                        className="absolute top-2 right-2 w-9 h-9 bg-white/95 text-gray-700 rounded-full shadow flex items-center justify-center hover:bg-red-500 hover:text-white transition-colors"
                        aria-label={`Șterge fotografia ${index + 1}`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  <label
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`relative aspect-square rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-gray-500 hover:text-[#4a74e6] hover:border-[#6994FF] ${
                      isDragging ? 'border-[#6994FF] bg-[#6994FF]/[0.06]' : 'border-gray-300'
                    }`}
                  >
                    {isUploading ? (
                      <Loader2 className="w-6 h-6 animate-spin text-[#6994FF]" />
                    ) : (
                      <Plus className="w-6 h-6" />
                    )}
                    <span className="text-sm font-medium">Adaugă mai multe</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e.target.files)}
                      className="hidden"
                      disabled={isUploading}
                    />
                  </label>
                </div>

                <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-gray-200 px-4 py-3 lg:static lg:bg-transparent lg:border-0 lg:p-0 lg:backdrop-blur-none">
                  <button
                    type="button"
                    onClick={handleContinueToConfigure}
                    className="w-full min-h-[52px] px-8 bg-[#6994FF] text-white rounded-xl hover:bg-[#5578DD] transition-colors font-semibold flex items-center justify-center gap-2 shadow-lg shadow-[#6994FF]/25"
                  >
                    Continuă la Configurare
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}
          </div>
          </div>
        )}

        {/* ---------------- STEP 2: CONFIGURE ---------------- */}
        {currentStep === 'configure' && (
          <div className="pt-0 pb-0 lg:py-8 lg:pb-10 grid lg:grid-cols-[minmax(0,1fr)_400px] gap-5 lg:gap-8 items-start">
            {/* Stage */}
            <section aria-label="Previzualizare" className="min-w-0">
              <div className="max-lg:rounded-none rounded-3xl overflow-hidden bg-[#EEF1F7]">
              <div
                ref={stageRef}
                className={`relative ${total > 1 ? 'h-[calc(100svh-240px)]' : 'h-[calc(100svh-148px)]'} min-h-[220px] lg:h-[calc(100vh-290px)] lg:min-h-[480px] lg:max-h-[700px]`}
                style={{
                  backgroundImage: 'radial-gradient(circle, rgba(105,148,255,0.22) 1px, transparent 1px)',
                  backgroundSize: '20px 20px',
                }}
              >
                <div className="hidden lg:flex absolute top-3 left-3 z-10 items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs text-gray-600 shadow-sm pointer-events-none">
                  <Move className="w-3.5 h-3.5" />
                  Trage imaginea pentru a ajusta poziția
                </div>
                {qualityTip && (
                  <div
                    role="status"
                    className={`absolute left-1/2 -translate-x-1/2 top-16 lg:top-3 z-20 max-w-[calc(100%-1.5rem)] flex items-center gap-3 rounded-2xl px-4 py-2.5 shadow-lg animate-fade-in ${
                      qualityTip === 'ok' ? 'bg-emerald-600 text-white' : 'bg-[#F97316] text-white'
                    }`}
                  >
                    <ShieldCheck className="w-5 h-5 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-tight">
                        {qualityTip === 'ok' ? 'Calitate verificată' : 'Calitate scăzută'}
                      </p>
                      <p className="text-xs leading-snug text-white/90">
                        {qualityTip === 'ok'
                          ? 'Fotografia are o calitate excelentă pentru imprimare.'
                          : 'Rezoluția fotografiei este mică și tabloul ar putea ieși neclar.'}
                      </p>
                    </div>
                    {qualityTip === 'low' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            handleRemoveImage(currentImageIndex);
                            setQualityTip(null);
                            setCurrentStep('upload-photo');
                          }}
                          className="flex-shrink-0 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-gray-900 text-xs font-semibold px-3 py-2 transition-colors"
                        >
                          Încarcă din nou
                        </button>
                        <button
                          type="button"
                          onClick={() => setQualityTip(null)}
                          aria-label="Închide"
                          className="flex-shrink-0 w-7 h-7 rounded-full bg-white/20 hover:bg-white/35 flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                )}
                {/* Zoom - right side */}
                <div className="lg:hidden absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 rounded-full bg-white/95 shadow-md ring-1 ring-black/5 p-1">
                  <button type="button" onClick={handleZoomOut} className="w-11 h-11 rounded-full flex items-center justify-center text-gray-700 active:bg-gray-100" aria-label="Micșorează">
                    <Minus className="w-5 h-5" />
                  </button>
                  <button type="button" onClick={handleZoomIn} className="w-11 h-11 rounded-full flex items-center justify-center text-gray-700 active:bg-gray-100" aria-label="Mărește">
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
                <div className="max-lg:hidden absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-1 rounded-full bg-white/95 shadow-md ring-1 ring-black/5 px-1 py-1.5">
                  <button type="button" onClick={handleZoomIn} className="w-9 h-9 rounded-full flex items-center justify-center text-gray-600 hover:bg-gray-100 flex-shrink-0" aria-label="Mărește">
                    <ZoomIn className="w-[18px] h-[18px]" />
                  </button>
                  <div className="relative w-9 h-28">
                    <input
                      type="range"
                      min={0.5}
                      max={3}
                      step={0.05}
                      value={imageScale}
                      onChange={(e) => setImageScale(Number(e.target.value))}
                      aria-label="Zoom"
                      className="absolute top-1/2 left-1/2 w-28 h-9 -translate-x-1/2 -translate-y-1/2 -rotate-90 accent-[#6994FF] cursor-pointer"
                    />
                  </div>
                  <button type="button" onClick={handleZoomOut} className="w-9 h-9 rounded-full flex items-center justify-center text-gray-600 hover:bg-gray-100 flex-shrink-0" aria-label="Micșorează">
                    <ZoomOut className="w-[18px] h-[18px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImageScale(1);
                      setImagePosition({ x: 0, y: 0 });
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-gray-600 hover:bg-gray-100 flex-shrink-0"
                    aria-label="Resetează zoom"
                    title="Reset"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>

                {/* Orientation - bottom, same pill style */}
                <div
                  role="radiogroup"
                  aria-label="Orientare"
                  className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 rounded-full bg-white/95 shadow-md ring-1 ring-black/5 pl-4 pr-1.5 py-1"
                >
                  <span className="text-sm font-semibold text-gray-900 mr-2">Orientare</span>
                  {([
                    { id: 'portrait', label: 'Portret', box: 'w-3.5 h-5' },
                    { id: 'landscape', label: 'Peisaj', box: 'w-5 h-3.5' },
                  ] as const).map(opt => {
                    const active = orientation === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={opt.label}
                        title={opt.label}
                        onClick={() => handleOrientationChange(opt.id)}
                        className={`w-11 h-9 rounded-full flex items-center justify-center transition-colors ${
                          active ? 'bg-[#6994FF] text-white' : 'text-gray-500 hover:bg-gray-100'
                        }`}
                      >
                        <span className={`${opt.box} border-2 border-current rounded-[3px]`} />
                      </button>
                    );
                  })}
                </div>

                <div
                  className="absolute inset-0 z-[5] touch-none select-none"
                  style={{ cursor: isDraggingImage ? 'grabbing' : 'grab' }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                />
                {frameW > 0 && (
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                    style={{ width: frameW, height: frameH, top: isCompact ? '50%' : `calc(50% - 28px)`, left: pad + boxW / 2 }}
                  >
                    {previewImages[currentImageIndex] && (
                      <img
                        src={previewImages[currentImageIndex]}
                        alt=""
                        aria-hidden="true"
                        className="select-none absolute max-w-none pointer-events-none opacity-20"
                        draggable={false}
                        style={{
                          width: imgW,
                          height: imgH,
                          top: '50%',
                          left: '50%',
                          transform: `translate(calc(-50% + ${imagePosition.x}px), calc(-50% + ${imagePosition.y}px)) scale(${imageScale})`,
                          transformOrigin: 'center',
                          transition: isDraggingImage ? 'none' : 'transform 0.1s',
                        }}
                      />
                    )}
                    <div
                      ref={cropFrameRef}
                      className="relative w-full h-full bg-white overflow-hidden select-none shadow-[0_2px_8px_rgba(30,50,110,0.25)]"
                    >
                      {previewImages[currentImageIndex] && (
                        <img
                          ref={imageRef}
                          src={previewImages[currentImageIndex]}
                          alt="Fotografia ta"
                          onLoad={(e) => {
                            const t = e.currentTarget;
                            if (t.naturalWidth && t.naturalHeight) setImgRatio(t.naturalWidth / t.naturalHeight);
                          }}
                          className="select-none absolute max-w-none pointer-events-none"
                          draggable={false}
                          style={{
                            width: imgW,
                            height: imgH,
                            top: '50%',
                            left: '50%',
                            transform: `translate(calc(-50% + ${imagePosition.x}px), calc(-50% + ${imagePosition.y}px)) scale(${imageScale})`,
                            transformOrigin: 'center',
                            transition: isDraggingImage ? 'none' : 'transform 0.1s',
                          }}
                        />
                      )}
                      <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.35) 1px, transparent 1px)', backgroundSize: '33.333% 33.333%', opacity: isDraggingImage ? 1 : 0, transition: 'opacity 0.2s' }} />
                      <div className="absolute inset-0 ring-2 ring-inset ring-[#6994FF] pointer-events-none" />
                    </div>
                    <div className="max-lg:hidden absolute -bottom-7 inset-x-0 text-center text-xs font-medium text-gray-500 pointer-events-none whitespace-nowrap">
                      {sizeChosen ? `${selectedSize} · ` : ''}{orientation === 'portrait' ? 'Portret' : 'Peisaj'}
                    </div>
                  </div>
                )}
              </div>

              </div>

              <div className="hidden lg:block mt-3">{CtaButton}</div>
            </section>

            {/* Options panel */}
            <aside className="max-lg:px-3 lg:sticky lg:top-24 rounded-2xl lg:border lg:border-gray-200 lg:p-6 lg:shadow-sm bg-white space-y-6">
              {total > 1 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-semibold text-gray-900">
                      Fotografia {currentImageIndex + 1} din {total}
                    </h2>
                    {imageConfigs.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setCurrentStep('upload-photo')}
                        className="max-lg:hidden text-xs text-gray-500 hover:text-gray-900 underline underline-offset-2"
                      >
                        Schimbă fotografiile
                      </button>
                    )}
                  </div>
                  {Filmstrip}
                </div>
              )}
              {total === 1 && imageConfigs.length === 0 && (
                <button
                  type="button"
                  onClick={() => setCurrentStep('upload-photo')}
                  className="max-lg:hidden text-xs text-gray-500 hover:text-gray-900 underline underline-offset-2"
                >
                  Schimbă fotografia
                </button>
              )}

              <div className="hidden lg:block relative">
                {showSizeTip && !sizeChosen && (
                  <div role="status" className="hidden lg:block absolute bottom-full left-0 right-0 mb-3 z-30">
                    <div className="animate-size-tip">
                      <div className="relative rounded-2xl bg-[#F97316] text-white shadow-xl shadow-orange-500/30 px-4 py-3.5 pr-11">
                        <p className="text-base font-bold leading-tight">Alege o dimensiune</p>
                        <p className="text-sm leading-snug mt-1 text-white/95">Trebuie să selectezi o dimensiune înainte de a continua. Între timp poți ajusta liber imaginea.</p>
                        <button
                          type="button"
                          onClick={() => setShowSizeTip(false)}
                          aria-label="Închide mesajul"
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white/20 hover:bg-white/35 flex items-center justify-center transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <span className="absolute -bottom-1.5 left-10 w-3.5 h-3.5 rotate-45 bg-[#F97316]" />
                      </div>
                    </div>
                  </div>
                )}
                <h2 className="text-sm font-semibold text-gray-900 mb-2">Dimensiune</h2>
                {renderSizeControl(2)}
              </div>
            </aside>
          </div>
        )}
      </div>

      {currentStep === 'configure' && (<>{showSizeTip && !sizeChosen && (
                  <div role="status" className="lg:hidden fixed inset-x-3 bottom-[88px] z-50">
                    <div className="animate-size-tip">
                      <div className="relative rounded-2xl bg-[#F97316] text-white shadow-xl shadow-orange-500/30 px-4 py-3.5 pr-11">
                        <p className="text-base font-bold leading-tight">Alege o dimensiune</p>
                        <p className="text-sm leading-snug mt-1 text-white/95">Trebuie să selectezi o dimensiune înainte de a continua. Între timp poți ajusta liber imaginea.</p>
                        <button
                          type="button"
                          onClick={() => setShowSizeTip(false)}
                          aria-label="Închide mesajul"
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white/20 hover:bg-white/35 flex items-center justify-center transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <span className="absolute -bottom-1.5 left-1/4 w-3.5 h-3.5 rotate-45 bg-[#F97316]" />
                      </div>
                    </div>
                  </div>
                )}</>)}
      {/* Mobile sticky action bar */}
      {currentStep === 'configure' && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-gray-200 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSizeDrawerOpen(true)}
              aria-haspopup="dialog"
              className={`min-h-[52px] px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-colors ${
                sizeChosen
                  ? 'border-[#6994FF] bg-[#6994FF]/[0.07] text-gray-900'
                  : 'border-[#6994FF] bg-white text-[#3f6be0]'
              }`}
            >
              {sizeChosen ? (
                <>
                  <Check className="w-5 h-5 text-[#6994FF] flex-shrink-0" />
                  <span className="min-w-0 text-left leading-tight">
                    <span className="block text-sm font-semibold truncate">{selectedSize}</span>
                    <span className="block text-xs text-gray-600 tabular-nums">{formatPrice(currentPrice)}</span>
                  </span>
                </>
              ) : (
                <>
                  <Ruler className="w-5 h-5 flex-shrink-0" />
                  <span className="text-[15px] font-semibold">Alege Dimensiune</span>
                </>
              )}
            </button>
            {MobileCta}
          </div>
        </div>
      )}

      {/* Mobile size drawer (right) */}
      {currentStep === 'configure' && (
        <div className={`lg:hidden fixed inset-0 z-[60] ${sizeDrawerOpen ? '' : 'pointer-events-none'}`} aria-hidden={!sizeDrawerOpen}>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Închide"
            onClick={() => setSizeDrawerOpen(false)}
            className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${sizeDrawerOpen ? 'opacity-100' : 'opacity-0'}`}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Alege dimensiunea"
            className={`absolute right-0 top-0 h-full w-[88%] max-w-sm bg-white shadow-2xl flex flex-col transition-transform duration-300 ease-out ${
              sizeDrawerOpen ? 'translate-x-0' : 'translate-x-full'
            }`}
          >
            <div className="flex items-center justify-between px-4 h-16 border-b border-gray-200 flex-shrink-0">
              <div>
                <h2 className="text-base font-semibold text-gray-900">Alege dimensiunea</h2>
                <p className="text-xs text-gray-500">{orientation === 'portrait' ? 'Portret' : 'Peisaj'}</p>
              </div>
              <button
                type="button"
                onClick={() => setSizeDrawerOpen(false)}
                className="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-gray-600 hover:bg-gray-100"
                aria-label="Închide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {renderSizeControl(1)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
