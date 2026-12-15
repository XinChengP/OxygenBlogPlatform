'use client';

import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PreviewImage } from '../../../types/gallery';
import { useNavigationVisibility } from '@/contexts/NavigationVisibilityContext';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import { Z_INDEX } from '@/utils/zIndex';
import {
  X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize2,
  Move, Keyboard, Info, Tag, Loader2, Download
} from 'lucide-react';

/** 下载按钮提示用的文件大小格式化 */
const formatFileSize = (bytes?: number): string => {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / 1024 / 1024;
  return mb >= 1 ? `${mb.toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`;
};

/** 灯箱缩放级别（模块常量，避免每次渲染生成新数组） */
const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

// ImagePreview组件属性
interface ImagePreviewProps {
  images: PreviewImage[];
  initialImage: PreviewImage;
  onClose: () => void;
}

// ImagePreview组件
const ImagePreview = ({ images, initialImage, onClose }: ImagePreviewProps) => {
  // 获取导航栏可见性控制
  const { setVisibility } = useNavigationVisibility();

  // 预览打开期间锁定页面滚动
  useBodyScrollLock(true);
  
  // 计算初始图片索引
  const initialIndex = images.findIndex(img => img.id === initialImage.id);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  
  // 缩放和拖拽状态
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showKeyboardHint, setShowKeyboardHint] = useState(false);
  
  // 获取当前图片
  const currentImage = images[currentIndex];

  /*
    灯箱先用 640 缩略图立即出图，再在后台加载 large（没有 large 时回退原图）。
    “下载原图”入口始终指向 currentImage.src，不受预览使用 large 的影响。
  */
  // 动图先用动态缩略图立即出画面，再后台换原图；静图仍用静态缩略图
  const thumbSrc = currentImage.thumbnailAnimated || currentImage.thumbnail || currentImage.src;
  const hdSrc = currentImage.large || currentImage.src;
  const [previewSrc, setPreviewSrc] = useState(thumbSrc);
  const [hdStatus, setHdStatus] = useState<'ready' | 'loading' | 'error' | 'slow'>(
    hdSrc === thumbSrc ? 'ready' : 'loading'
  );

  // 用 layout effect：切换上一张/下一张时在绘制前把主图重置为新缩略图，
  // 避免先闪一帧上一张的高清图。
  useLayoutEffect(() => {
    const thumb = currentImage.thumbnailAnimated || currentImage.thumbnail || currentImage.src;
    const hd = currentImage.large || currentImage.src;

    setPreviewSrc(thumb);

    if (hd === thumb) {
      setHdStatus('ready');
      return;
    }

    setHdStatus('loading');
    let cancelled = false;
    let slowTimer: ReturnType<typeof setTimeout> | null = null;
    const preloader = new Image();

    // 原图可能十几 MB，图床慢时不能一直显示“高清加载中”
    slowTimer = setTimeout(() => {
      if (!cancelled) setHdStatus('slow');
    }, 20000);

    preloader.onload = () => {
      if (slowTimer) clearTimeout(slowTimer);
      if (cancelled) return;
      setPreviewSrc(hd);
      setHdStatus('ready');
    };
    preloader.onerror = () => {
      if (slowTimer) clearTimeout(slowTimer);
      if (!cancelled) setHdStatus('error');
    };
    preloader.src = hd;

    return () => {
      cancelled = true;
      if (slowTimer) clearTimeout(slowTimer);
      preloader.onload = null;
      preloader.onerror = null;
      preloader.src = '';
    };
  }, [currentImage]);

  /*
    预加载相邻图片的缩略图 / 高清图：灯箱里用左右键连续浏览时，
    下一张往往要先等缩略图再等高清图，连续翻图会一顿一顿的。
    这里只预取 thumb 和 large（最多两张），不预取动图原文件，避免一次拉数 MB。
  */
  useEffect(() => {
    if (images.length < 2) return;

    const neighbors = [
      images[(currentIndex + 1) % images.length],
      images[(currentIndex - 1 + images.length) % images.length],
    ];
    for (const image of neighbors) {
      for (const src of [image.thumbnail, image.large]) {
        if (!src) continue;
        const preloader = new Image();
        preloader.decoding = 'async';
        preloader.src = src;
      }
    }
  }, [currentIndex, images]);
  
  // 容器引用
  const containerRef = useRef<HTMLDivElement>(null);
  // 实际图片节点：用于按缩放后的尺寸限制拖拽范围
  const imgRef = useRef<HTMLImageElement>(null);

  // 拖拽 / 触屏滑动状态（pointer capture 避免鼠标移出图片后丢失事件）
  const dragPointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const swipePointerRef = useRef<{ id: number; x: number; y: number } | null>(null);

  // 重置缩放和位置
  const resetTransform = useCallback(() => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  }, []);
  
  // 放大
  const zoomIn = useCallback(() => {
    setScale(prev => {
      const nextLevel = ZOOM_LEVELS.find(level => level > prev);
      return nextLevel || 3;
    });
  }, []);
  
  // 缩小
  const zoomOut = useCallback(() => {
    setScale(prev => {
      const prevLevel = [...ZOOM_LEVELS].reverse().find(level => level < prev);
      return prevLevel || 0.5;
    });
  }, []);

  /**
   * 限制拖拽范围：缩放后图片边缘最多拖到视口边缘，避免把图拖出屏幕后“找不回来”。
   * 位置是屏幕像素（CSS 里 translate 放在 scale 内层，实际位移等于 position）。
   */
  const clampPosition = useCallback((pos: { x: number; y: number }, currentScale: number) => {
    const img = imgRef.current;
    if (!img || typeof window === 'undefined') return pos;

    const maxX = Math.max(0, (img.clientWidth * currentScale - window.innerWidth) / 2);
    const maxY = Math.max(0, (img.clientHeight * currentScale - window.innerHeight) / 2);

    return {
      x: Math.min(maxX, Math.max(-maxX, pos.x)),
      y: Math.min(maxY, Math.max(-maxY, pos.y)),
    };
  }, []);

  // 缩放变化后重新校正位置，避免从 2x 缩回 1x 时图片停在屏幕外
  useEffect(() => {
    setPosition(prev => clampPosition(prev, scale));
  }, [scale, clampPosition]);

  // 滚轮缩放：桌面端看图更顺手；阻止默认滚动，避免页面跟着动
  useEffect(() => {
    const target = containerRef.current;
    if (!target) return;

    const handleWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      if (event.deltaY < 0) {
        zoomIn();
      } else {
        zoomOut();
      }
    };

    target.addEventListener('wheel', handleWheel, { passive: false });
    return () => target.removeEventListener('wheel', handleWheel);
  }, [zoomIn, zoomOut]);
  
  // 切换到上一张图片
  const handlePrev = useCallback(() => {
    setCurrentIndex(prev => (prev === 0 ? images.length - 1 : prev - 1));
    resetTransform();
  }, [images.length, resetTransform]);
  
  // 切换到下一张图片
  const handleNext = useCallback(() => {
    setCurrentIndex(prev => (prev === images.length - 1 ? 0 : prev + 1));
    resetTransform();
  }, [images.length, resetTransform]);
  
  // 键盘事件处理
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    switch (e.key) {
      case 'Escape':
        onClose();
        break;
      case 'ArrowLeft':
        handlePrev();
        break;
      case 'ArrowRight':
        handleNext();
        break;
      case '+':
      case '=':
        zoomIn();
        break;
      case '-':
        zoomOut();
        break;
      case '0':
        resetTransform();
        break;
      case 'i':
      case 'I':
        setShowInfo(prev => !prev);
        break;
      case '?':
        setShowKeyboardHint(prev => !prev);
        break;
      default:
        break;
    }
  }, [onClose, handlePrev, handleNext, zoomIn, zoomOut, resetTransform]);
  
  /*
    指针拖拽（同时覆盖鼠标和触屏）：
    - scale > 1：拖拽平移查看细节，pointer capture 保证移出图片后不丢事件
    - scale == 1 的触屏：记录起点，松手时按水平位移切换上一张/下一张
  */
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (scale > 1) {
      dragPointerRef.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: position.x,
        originY: position.y,
      };
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // 合成事件或指针已释放时可能失败，忽略即可
      }
      return;
    }

    if (e.pointerType === 'touch' && images.length > 1) {
      swipePointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // 合成事件或指针已释放时可能失败，忽略即可
      }
    }
  }, [scale, position.x, position.y, images.length]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragPointerRef.current;
    if (!drag || drag.id !== e.pointerId) return;

    const next = {
      x: drag.originX + e.clientX - drag.startX,
      y: drag.originY + e.clientY - drag.startY,
    };
    setPosition(clampPosition(next, scale));
  }, [clampPosition, scale]);

  const handlePointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragPointerRef.current;
    if (drag && drag.id === e.pointerId) {
      dragPointerRef.current = null;
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // 指针已释放时忽略
        }
      }
      return;
    }

    const swipe = swipePointerRef.current;
    if (!swipe || swipe.id !== e.pointerId) return;
    swipePointerRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // 指针已释放时忽略
      }
    }

    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    // 水平滑动超过 60px 且明显大于垂直位移时才翻页，避免误触
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (dx > 0) {
        handlePrev();
      } else {
        handleNext();
      }
    }
  }, [handlePrev, handleNext]);

  const handlePointerCancel = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerRef.current?.id === e.pointerId) {
      dragPointerRef.current = null;
      setIsDragging(false);
    }
    if (swipePointerRef.current?.id === e.pointerId) {
      swipePointerRef.current = null;
    }
  }, []);
  
  // 双击切换缩放
  const handleDoubleClick = useCallback(() => {
    if (scale === 1) {
      setScale(2);
    } else {
      resetTransform();
    }
  }, [scale, resetTransform]);
  
  // 点击背景关闭预览
  const handleBackgroundClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };
  
  // 添加键盘事件监听
  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);
  
  // 预览打开时隐藏导航栏，关闭时恢复
  useEffect(() => {
    // 隐藏导航栏
    setVisibility(false);
    
    // 组件卸载时恢复导航栏
    return () => {
      setVisibility(true);
    };
  }, [setVisibility]);
  
  return (
    <motion.div 
      className="fixed inset-0 flex items-center justify-center bg-black/95 backdrop-blur-md"
      style={{ zIndex: Z_INDEX.modalBackdrop }}
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onClick={handleBackgroundClick}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* 顶部工具栏 */}
      <motion.div 
        className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/60 to-transparent"
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3, delay: 0.1 }}
      >
        {/* 左侧：图片计数（仅在有多张图片时显示） */}
        {images.length > 1 && (
          <div className="flex items-center gap-2 text-white/80">
            <span className="text-sm font-medium">
              {currentIndex + 1} / {images.length}
            </span>
          </div>
        )}
        
        {/* 中间：缩放控制 */}
        <div className="flex items-center gap-1 bg-white/10 rounded-full px-2 py-1 backdrop-blur-sm">
          <motion.button
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-colors"
            onClick={zoomOut}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            title="缩小 (-)"
          >
            <ZoomOut className="w-4 h-4" />
          </motion.button>
          
          <span className="text-white text-sm font-medium min-w-[60px] text-center">
            {Math.round(scale * 100)}%
          </span>
          
          <motion.button
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-colors"
            onClick={zoomIn}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            title="放大 (+)"
          >
            <ZoomIn className="w-4 h-4" />
          </motion.button>
          
          <div className="w-px h-4 bg-white/20 mx-1"></div>
          
          <motion.button
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-colors"
            onClick={resetTransform}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            title="重置 (0)"
          >
            <Maximize2 className="w-4 h-4" />
          </motion.button>
        </div>
        
        {/* 右侧：操作按钮（归入统一玻璃胶囊组，与中部缩放控件同构，避免按钮散落） */}
        <div className="flex items-center gap-1 bg-white/10 rounded-full px-1.5 py-1 backdrop-blur-sm">
          {/* 原图下载：始终指向 currentImage.src，不受灯箱预览使用 large 的影响 */}
          <a
            href={currentImage.src}
            download
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="p-2 text-white/80 hover:text-white hover:bg-white/15 rounded-full transition-colors"
            title={`下载原图${currentImage.size ? `（${formatFileSize(currentImage.size)}）` : ''}`}
            aria-label="下载原图"
          >
            <Download className="w-4 h-4" />
          </a>

          <motion.button
            className={`p-2 rounded-full transition-colors ${showInfo ? 'text-primary bg-primary/20' : 'text-white/80 hover:text-white hover:bg-white/15'}`}
            onClick={() => setShowInfo(prev => !prev)}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            title="图片信息 (I)"
          >
            <Info className="w-4 h-4" />
          </motion.button>
          
          <motion.button
            className={`p-2 rounded-full transition-colors ${showKeyboardHint ? 'text-primary bg-primary/20' : 'text-white/80 hover:text-white hover:bg-white/15'}`}
            onClick={() => setShowKeyboardHint(prev => !prev)}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            title="快捷键 (?)"
          >
            <Keyboard className="w-4 h-4" />
          </motion.button>
          
          <motion.button
            className="p-2 text-white/80 hover:text-white hover:bg-white/15 rounded-full transition-colors"
            onClick={onClose}
            autoFocus
            aria-label="关闭图片预览"
            whileHover={{ scale: 1.1, rotate: 90 }}
            whileTap={{ scale: 0.9 }}
            title="关闭 (Esc)"
          >
            <X className="w-5 h-5" />
          </motion.button>
        </div>
      </motion.div>
      
      {/* 左右切换按钮（仅在有多张图片时显示） */}
      {images.length > 1 && (
        <>
          <motion.button
            className="absolute left-4 z-10 p-3 text-white/60 hover:text-white bg-white/10 hover:bg-white/20 rounded-full backdrop-blur-sm transition-colors"
            onClick={handlePrev}
            initial={{ x: -50, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ duration: 0.3, delay: 0.2 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            aria-label="上一张"
          >
            <ChevronLeft className="w-6 h-6" />
          </motion.button>

          <motion.button
            className="absolute right-4 z-10 p-3 text-white/60 hover:text-white bg-white/10 hover:bg-white/20 rounded-full backdrop-blur-sm transition-colors"
            onClick={handleNext}
            initial={{ x: 50, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ duration: 0.3, delay: 0.2 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            aria-label="下一张"
          >
            <ChevronRight className="w-6 h-6" />
          </motion.button>
        </>
      )}
      
      {/* 图片容器 */}
      <motion.div 
        ref={containerRef}
        className="relative max-w-[90vw] max-h-[85vh] flex items-center justify-center cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerCancel}
        onDoubleClick={handleDoubleClick}
        style={{ touchAction: scale > 1 ? 'none' : 'pan-y' }}
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ duration: 0.3 }}
      >
        <motion.img
          ref={imgRef}
          src={previewSrc}
          alt={currentImage.alt}
          className="max-w-full max-h-[85vh] object-contain rounded-lg select-none"
          style={{
            transform: `scale(${scale}) translate(${position.x / scale}px, ${position.y / scale}px)`,
            transition: isDragging ? 'none' : 'transform 0.2s ease-out'
          }}
          draggable={false}
        />

        {/* 高清图加载状态：缩略图已经可见，这里只做轻量提示 */}
        {hdStatus === 'loading' && (
          <div className="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs text-white/85 backdrop-blur-sm">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            高清加载中…
          </div>
        )}
        {hdStatus === 'error' || hdStatus === 'slow' ? (
          <div className="pointer-events-none absolute right-3 top-3 z-10 rounded-full bg-black/55 px-3 py-1.5 text-xs text-white/70 backdrop-blur-sm">
            {hdStatus === 'slow' ? '高清加载较慢，当前为缩略图' : '高清加载失败，当前为缩略图'}
          </div>
        ) : null}

        {/* 拖拽提示 */}
        {scale > 1 && !isDragging && (
          <motion.div 
            className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 text-white/60 text-sm bg-black/30 px-3 py-1.5 rounded-full backdrop-blur-sm"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <Move className="w-4 h-4" />
            <span>拖拽查看细节 · 双击还原</span>
          </motion.div>
        )}
      </motion.div>
      
      {/* 底部信息栏 */}
      <motion.div 
        className="absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-black/60 to-transparent py-4 px-6"
        initial={{ y: 50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3, delay: 0.1 }}
      >
        <div className="flex items-center justify-center">
          <div className="text-center">
            <p className="text-white text-lg font-medium truncate">{currentImage.alt}</p>
            {/* 分类 chip：天依蓝描边 + 淡底，与全站 pill 语言一致 */}
            {currentImage.category && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-primary/35 bg-primary/15 px-2.5 py-0.5 text-xs text-primary">
                <Tag className="w-3 h-3" />
                {currentImage.category}
              </span>
            )}
          </div>
        </div>
      </motion.div>
      
      {/* 图片信息面板 */}
      <AnimatePresence>
        {showInfo && (
          <motion.div
            className="absolute top-16 right-4 z-20 bg-black/80 backdrop-blur-md rounded-lg p-4 text-white min-w-[200px]"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
          >
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Info className="w-4 h-4 text-primary" />
              图片信息
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-white/60">描述</span>
                <span className="text-white truncate max-w-[120px]">{currentImage.alt}</span>
              </div>
              {currentImage.category && (
                <div className="flex justify-between">
                  <span className="text-white/60">分类</span>
                  <span className="text-primary">{currentImage.category}</span>
                </div>
              )}
              {images.length > 1 && (
                <div className="flex justify-between">
                  <span className="text-white/60">索引</span>
                  <span>{currentIndex + 1} / {images.length}</span>
                </div>
              )}
              {currentImage.width && currentImage.height ? (
                <div className="flex justify-between">
                  <span className="text-white/60">尺寸</span>
                  <span className="tabular-nums">
                    {currentImage.width} × {currentImage.height}
                  </span>
                </div>
              ) : null}
              {currentImage.size ? (
                <div className="flex justify-between">
                  <span className="text-white/60">大小</span>
                  <span className="tabular-nums">{formatFileSize(currentImage.size)}</span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-white/60">缩放</span>
                <span>{Math.round(scale * 100)}%</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* 键盘快捷键提示 */}
      <AnimatePresence>
        {showKeyboardHint && (
          <motion.div
            className="absolute top-16 right-4 z-20 bg-black/80 backdrop-blur-md rounded-lg p-4 text-white min-w-[220px]"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
          >
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-primary" />
              快捷键
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-white/60">上一张</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">←</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">下一张</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">→</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">放大</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">+</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">缩小</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">-</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">重置</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">0</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">滚轮缩放</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">滚轮</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">双击放大/还原</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">双击</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">触屏翻页</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">左右滑</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">图片信息</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">I</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">快捷键</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">?</kbd>
              </div>
              <div className="flex justify-between">
                <span className="text-white/60">关闭</span>
                <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs">Esc</kbd>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* 缩略图导航（仅在有多张图片时显示） */}
      {images.length > 1 && (
        <motion.div
          className="absolute bottom-20 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-black/50 backdrop-blur-sm rounded-full px-3 py-2"
          initial={{ y: 50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.3 }}
        >
          {images.slice(Math.max(0, currentIndex - 2), Math.min(images.length, currentIndex + 3)).map((img, idx) => {
            const actualIndex = Math.max(0, currentIndex - 2) + idx;
            return (
              <motion.button
                key={img.id}
                className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition-all ${
                  actualIndex === currentIndex
                    /* 激活项：天依蓝描边 + 微光，明确当前所在位置 */
                    ? 'border-primary scale-110 shadow-[0_0_12px_rgba(102,204,255,0.45)]'
                    : 'border-white/20 opacity-50 hover:opacity-80'
                }`}
                onClick={() => {
                  setCurrentIndex(actualIndex);
                  resetTransform();
                }}
                whileHover={{ scale: actualIndex === currentIndex ? 1.1 : 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                <img
                  // 底部缩略图条用缩略图（thumbnail）渲染：宽 48px 的格子若加载原图，
                  // 单张动辄 2~3MB，5 格就要下载十几 MB，是预览面板卡顿的来源
                  src={img.thumbnail || img.src}
                  alt={img.alt}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
              </motion.button>
            );
          })}
        </motion.div>
      )}
    </motion.div>
  );
};

export default ImagePreview;
