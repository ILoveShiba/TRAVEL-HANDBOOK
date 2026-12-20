import React, { useRef, useState, useEffect, useCallback } from 'react';

export interface InviteShowcaseCarouselProps {
  onOpenSamplePreview: () => void;
}

const SLIDE_LABELS = ['01 大廳頁面', '02 編輯頁面', '03 預覽模式'];

/**
 * 春櫻晴藍邀請頁左欄：
 * 精簡標題 ＋ 直式 3 模式單張左右滑動輪播（大廳 3 本範例手冊 / 編輯頁 / 唯讀預覽）
 * 支援手機觸控滑動、桌機滑鼠拖曳、左右箭頭、鍵盤方向鍵與分頁切換
 */
export const InviteShowcaseCarousel: React.FC<InviteShowcaseCarouselProps> = ({
  onOpenSamplePreview,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [currentSlide, setCurrentSlide] = useState<number>(0);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startScroll: number;
  }>({ active: false, startX: 0, startScroll: 0 });
  const scrollTimerRef = useRef<number | null>(null);

  const totalSlides = SLIDE_LABELS.length;

  const goToSlide = useCallback(
    (idx: number) => {
      const target = (idx + totalSlides) % totalSlides;
      setCurrentSlide(target);
      const vp = viewportRef.current;
      if (vp) {
        vp.scrollTo({ left: target * vp.clientWidth, behavior: 'smooth' });
      }
    },
    [totalSlides]
  );

  const stepSlide = useCallback(
    (delta: number) => {
      goToSlide(currentSlide + delta);
    },
    [currentSlide, goToSlide]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') stepSlide(-1);
      if (e.key === 'ArrowRight') stepSlide(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepSlide]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current.active || !viewportRef.current) return;
      const dx = e.pageX - dragRef.current.startX;
      viewportRef.current.scrollLeft = dragRef.current.startScroll - dx;
    };
    const onMouseUp = (e: MouseEvent) => {
      if (!dragRef.current.active || !viewportRef.current) return;
      dragRef.current.active = false;
      viewportRef.current.style.scrollBehavior = 'smooth';
      const dx = e.pageX - dragRef.current.startX;
      if (Math.abs(dx) > 45) {
        goToSlide(dx < 0 ? currentSlide + 1 : currentSlide - 1);
      } else {
        goToSlide(currentSlide);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [currentSlide, goToSlide]);

  const handleScroll = () => {
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      const vp = viewportRef.current;
      if (vp && vp.clientWidth > 0) {
        const idx = Math.round(vp.scrollLeft / vp.clientWidth);
        setCurrentSlide(Math.max(0, Math.min(totalSlides - 1, idx)));
      }
    }, 60);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const vp = viewportRef.current;
    if (!vp) return;
    dragRef.current = {
      active: true,
      startX: e.pageX,
      startScroll: vp.scrollLeft,
    };
    vp.style.scrollBehavior = 'auto';
  };

  return (
    <section className="flex flex-col gap-3 min-w-0">
      {/* 精簡標頭 */}
      <div className="flex flex-col gap-1.5">
        <div
          className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em]"
          style={{ color: '#6b96ba' }}
        >
          <span
            className="w-6 h-0.5 rounded-full inline-block"
            style={{ backgroundColor: '#C7A8B0' }}
          />
          <span>TRAVEL HANDBOOK STUDIO · 受邀體驗</span>
        </div>
        <h1
          className="font-serif text-[21px] sm:text-[24px] font-bold leading-snug"
          style={{ color: '#2d3748' }}
        >
          把每一趟自由行，整理成
          <span
            className="whitespace-nowrap inline-block px-0.5"
            style={{
              color: '#6b96ba',
              background: 'linear-gradient(180deg, transparent 64%, rgba(216,192,192,0.45) 64%)',
            }}
          >
            手機一滑就懂
          </span>
          <br className="hidden sm:inline" />
          的專屬旅遊手冊
        </h1>
      </div>

      {/* 切換分頁標籤列 */}
      <div
        className="flex items-center pb-2"
        style={{ borderBottom: '1px solid #D9D8E8' }}
        role="tablist"
        aria-label="實機畫面切換"
      >
        <div className="inline-flex flex-wrap gap-1.5">
          {SLIDE_LABELS.map((label, idx) => {
            const active = currentSlide === idx;
            return (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => goToSlide(idx)}
                className="px-3 py-1.5 rounded-[5px] text-xs font-semibold transition-all cursor-pointer border"
                style={
                  active
                    ? {
                        backgroundColor: '#C7A8B0',
                        color: '#ffffff',
                        borderColor: '#C7A8B0',
                      }
                    : {
                        backgroundColor: '#ffffff',
                        color: '#707d91',
                        borderColor: '#D9D8E8',
                      }
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 直式單張輪播外殼 */}
      <div
        className="relative bg-white rounded-[14px] overflow-hidden select-none"
        style={{
          border: '1px solid #D9D8E8',
          borderTop: '3px solid #91BADA',
          boxShadow: '0 8px 24px rgba(168, 184, 200, 0.18)',
        }}
      >
        {/* 左右箭頭 */}
        <button
          type="button"
          aria-label="上一張範例畫面"
          onClick={() => stepSlide(-1)}
          className="absolute left-2 top-[46%] -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-white/95 hover:bg-[#C7A8B0] text-[#2d3748] hover:text-white border border-[#D9D8E8] hover:border-[#C7A8B0] text-lg font-bold flex items-center justify-center shadow-md transition-colors cursor-pointer"
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="下一張範例畫面"
          onClick={() => stepSlide(1)}
          className="absolute right-2 top-[46%] -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-white/95 hover:bg-[#C7A8B0] text-[#2d3748] hover:text-white border border-[#D9D8E8] hover:border-[#C7A8B0] text-lg font-bold flex items-center justify-center shadow-md transition-colors cursor-pointer"
        >
          ›
        </button>

        {/* 可橫向滑動／拖曳視窗 */}
        <div
          ref={viewportRef}
          onScroll={handleScroll}
          onMouseDown={handleMouseDown}
          className="flex overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth cursor-grab active:cursor-grabbing"
        >
          {/* ==================== Slide 1：直式大廳頁面（新會員 3 本範例手冊） ==================== */}
          <div className="w-full shrink-0 snap-start px-7 pt-4 pb-3.5 flex justify-center">
            <div
              className="w-full max-w-[340px] rounded-[14px] overflow-hidden flex flex-col relative text-[9.5px]"
              style={{
                aspectRatio: '9 / 13.8',
                border: '1.5px solid #D9D8E8',
                background: 'linear-gradient(180deg, #ecebf5 0%, #f8f7fb 36%, #fcf9fa 72%, #f4eaec 100%)',
                boxShadow: '0 10px 26px rgba(145, 165, 190, 0.22)',
                color: '#414c5e',
              }}
            >
              <div className="flex-1 p-2.5 flex flex-col gap-1.5 overflow-hidden">
                {/* 頂部漸層會員列 */}
                <div
                  className="rounded-lg px-2 py-1.5 flex items-center justify-between gap-1 text-white text-[8px] shrink-0"
                  style={{
                    background: 'linear-gradient(90deg, #6b97bd 0%, #91BADA 52%, #C7A8B0 100%)',
                    borderBottom: '2px solid #D9D8E8',
                  }}
                >
                  <div className="flex items-center gap-1">
                    <span className="px-1.5 py-0.5 rounded bg-white/20 border border-white/30 font-bold">
                      ☰ 選單
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-blue-600/30 border border-white/30 font-bold">
                      G 會員：Anna
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="px-1.5 py-0.5 rounded bg-white/20 border border-white/30 font-bold">
                      🎨 版面設定
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-rose-900/45 border border-white/25 font-bold">
                      🚪 登出
                    </span>
                  </div>
                </div>

                {/* 標題與開啟新旅程 */}
                <div className="flex items-center justify-between gap-1.5">
                  <div className="font-serif text-[12px] font-bold text-[#2d3748] tracking-wide">
                    ✈️ 旅遊手冊管理中心
                  </div>
                  <span
                    className="text-white text-[8px] font-bold px-2 py-1 rounded-[5px] whitespace-nowrap"
                    style={{ backgroundColor: '#C7A8B0' }}
                  >
                    ➕ 開啟新旅程
                  </span>
                </div>

                {/* 工具列 */}
                <div className="flex items-center justify-between gap-1 text-[7.5px]">
                  <span className="bg-white border border-slate-300 rounded-[5px] p-[1.5px] inline-flex gap-0.5 font-bold">
                    <span
                      className="text-white px-1.5 py-0.5 rounded-[3px]"
                      style={{
                        background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                      }}
                    >
                      ▦ 卡片
                    </span>
                    <span className="text-slate-600 px-1.5 py-0.5">☰ 清單</span>
                  </span>
                  <span className="bg-white border border-slate-300 rounded-[5px] px-1.5 py-0.5 font-bold text-slate-600">
                    🔃 排序：出發日期
                  </span>
                  <span className="bg-white border border-rose-300 rounded-[5px] px-1.5 py-0.5 font-bold text-rose-700">
                    🗑️ 刪除
                  </span>
                </div>

                <div className="text-[9.5px] font-bold text-slate-700 flex items-center gap-1.5">
                  <span>🧳 籌備與進行中專案</span>
                  <span className="text-[7.8px] bg-slate-200 text-slate-600 px-1.5 py-0.2 rounded-full">
                    3
                  </span>
                </div>

                {/* 3 本新會員範例專案卡片 */}
                <div className="flex-1 flex flex-col gap-1.5 min-h-0">
                  {[
                    {
                      title: '(範例) 東京 5 日風格隨身手冊',
                      dates: '2026-11-20 ~ 2026-11-24',
                      days: '5天4夜',
                      cover:
                        'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=400&q=80',
                    },
                    {
                      title: '(範例) 北海道秋日散策',
                      dates: '2026-12-08 ~ 2026-12-12',
                      days: '5天4夜',
                      cover:
                        'https://images.unsplash.com/photo-1542051841857-5f90071e7989?auto=format&fit=crop&w=400&q=80',
                    },
                    {
                      title: '(範例) 胡志明市城市漫遊',
                      dates: '2026-04-30 ~ 2026-05-03',
                      days: '4天3夜',
                      cover:
                        'https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&w=400&q=80',
                    },
                  ].map((proj) => (
                    <div
                      key={proj.title}
                      className="flex-1 bg-white rounded-[9px] p-1.5 flex gap-2 items-stretch"
                      style={{
                        border: '1px solid #D9D8E8',
                        boxShadow: '0 3px 10px rgba(168,184,200,0.14)',
                      }}
                    >
                      <div
                        className="w-[82px] rounded-md bg-cover bg-center relative shrink-0"
                        style={{ backgroundImage: `url('${proj.cover}')` }}
                      >
                        <span className="absolute top-1 left-1 bg-slate-900/75 text-white text-[6.8px] font-bold px-1 py-0.5 rounded-[3px]">
                          籌備中
                        </span>
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <div className="text-[9.5px] font-bold text-slate-900 truncate">
                          {proj.title}
                        </div>
                        <div className="flex items-center gap-1 text-[6.8px] font-bold">
                          <span className="px-1.5 py-0.2 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                            ✈️ 國外
                          </span>
                          <span className="px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            {proj.days}
                          </span>
                        </div>
                        <div className="text-[7.4px] text-slate-500">📅 {proj.dates}</div>
                        <div className="text-[7.4px] text-slate-500">👥 Anna、Charles</div>
                        <div className="mt-auto pt-0.5 flex gap-1">
                          <span className="flex-1 text-center text-[7.8px] font-bold py-0.5 rounded bg-blue-50 text-blue-600">
                            ✏️ 編輯行程
                          </span>
                          <span className="flex-1 text-center text-[7.8px] font-bold py-0.5 rounded bg-amber-50 text-amber-800">
                            📖 翻閱手冊
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ==================== Slide 2：直式編輯頁面（編輯 (範例) 東京 5 日） ==================== */}
          <div className="w-full shrink-0 snap-start px-7 pt-4 pb-3.5 flex justify-center">
            <div
              className="w-full max-w-[340px] rounded-[14px] overflow-hidden flex flex-col relative text-[9.5px]"
              style={{
                aspectRatio: '9 / 13.8',
                border: '1.5px solid #D9D8E8',
                background: 'linear-gradient(180deg, #ecebf5 0%, #f8f7fb 36%, #fcf9fa 72%, #f4eaec 100%)',
                boxShadow: '0 10px 26px rgba(145, 165, 190, 0.22)',
                color: '#414c5e',
              }}
            >
              {/* 第一層 mini-nav */}
              <div
                className="px-2.5 py-1.5 flex items-center justify-between gap-1 text-white text-[8px] shrink-0"
                style={{
                  background: 'linear-gradient(90deg, #6b97bd 0%, #91BADA 52%, #C7A8B0 100%)',
                  borderBottom: '1px solid #7290ae',
                }}
              >
                <div className="flex items-center gap-1 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-white/20 font-bold">☰</span>
                  <span className="px-1.5 py-0.5 rounded bg-blue-600 font-bold whitespace-nowrap">
                    ⬅ 返回大廳
                  </span>
                  <span className="font-bold text-[#f7e4e8] truncate">
                    [Anna] (範例) 東京 5 日
                  </span>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-white/20 font-bold whitespace-nowrap">
                  ＋ 新旅程
                </span>
              </div>

              {/* 第二、三層置頂標題與無框純文字選單 */}
              <div
                className="px-2.5 py-1.5 flex flex-col gap-1.5 shrink-0"
                style={{
                  background: 'rgba(255,255,255,0.8)',
                  borderBottom: '1px solid #D9D8E8',
                }}
              >
                <div
                  className="rounded-md px-2 py-1 flex items-center justify-between text-white"
                  style={{
                    background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                    borderBottom: '2px solid #D9D8E8',
                  }}
                >
                  <span className="font-serif text-[10px] font-bold tracking-wider">
                    旅行手冊製作系統
                  </span>
                  <div className="flex gap-1 text-[7.3px] font-bold">
                    <span className="bg-blue-600 px-1.5 py-0.5 rounded">🤝 開啟共同編輯</span>
                    <span className="bg-slate-700/75 px-1.5 py-0.5 rounded">⚡ 快捷</span>
                  </div>
                </div>

                <div className="flex gap-1 overflow-hidden">
                  {['基本', '旅伴', '航班', '飯店', '行程', '購物', '費用統計'].map((t, i) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded-[4px] text-[7.8px] font-semibold whitespace-nowrap border"
                      style={
                        i === 0
                          ? { backgroundColor: '#C7A8B0', color: '#fff', borderColor: '#C7A8B0' }
                          : { backgroundColor: '#fff', color: '#707d91', borderColor: '#D9D8E8' }
                      }
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              {/* 表單區 */}
              <div className="flex-1 px-2.5 pt-2 pb-10 flex flex-col gap-1.5 overflow-hidden">
                <div
                  className="bg-white rounded-md overflow-hidden"
                  style={{ border: '1.5px solid #C7A8B0' }}
                >
                  <div
                    className="px-2 py-1 flex items-center justify-between text-white font-serif text-[9px] font-bold"
                    style={{
                      background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                      borderBottom: '1.5px solid #D9D8E8',
                    }}
                  >
                    <span className="border-l-[3px] border-[#C7A8B0] pl-1.5">
                      旅遊手冊命名與副標題 ✏️
                    </span>
                    <span>▲</span>
                  </div>
                  <div className="p-2 flex flex-col gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[7.6px] font-bold text-slate-600">旅遊類型：</span>
                      <span className="inline-flex bg-slate-100 rounded p-0.5 gap-0.5 text-[7.4px] font-bold">
                        <span className="bg-slate-700 text-white px-1.5 py-0.5 rounded-[4px]">
                          ✈️ 國外旅遊
                        </span>
                        <span className="text-slate-500 px-1.5 py-0.5">🚗 國內旅遊</span>
                      </span>
                    </div>
                    <div>
                      <div className="text-[7.5px] font-bold text-slate-600 mb-0.5">
                        手冊大標題：
                      </div>
                      <div className="border border-slate-300 rounded px-1.5 py-1 text-[8.3px] text-slate-800 bg-white">
                        (範例) 東京 5 日風格隨身手冊
                      </div>
                    </div>
                    <div>
                      <div className="text-[7.5px] font-bold text-slate-600 mb-0.5">副標題：</div>
                      <div className="border border-slate-300 rounded px-1.5 py-1 text-[8.3px] text-slate-800 bg-white">
                        東京深秋漫步 ｜ 11/20 (五) － 11/24 (二)
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <div className="text-[7.5px] font-bold text-slate-600 mb-0.5">
                          出發日期：
                        </div>
                        <div className="border border-slate-300 rounded px-1.5 py-1 text-[8.3px] text-slate-800 bg-white">
                          2026-11-20
                        </div>
                      </div>
                      <div>
                        <div className="text-[7.5px] font-bold text-slate-600 mb-0.5">
                          結束日期：
                        </div>
                        <div className="border border-slate-300 rounded px-1.5 py-1 text-[8.3px] text-slate-800 bg-white">
                          2026-11-24
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {[
                  '旅行夥伴',
                  '航班資訊',
                  '住宿飯店',
                  '每日行程與景點規劃',
                  '購物採買清單',
                  '費用預算統計',
                ].map((sec) => (
                  <div
                    key={sec}
                    className="bg-white rounded-md overflow-hidden"
                    style={{ border: '1px solid #D9D8E8' }}
                  >
                    <div
                      className="px-2 py-1 flex items-center justify-between text-white font-serif text-[8.8px] font-bold"
                      style={{
                        background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                        borderBottom: '1.5px solid #D9D8E8',
                      }}
                    >
                      <span className="border-l-[3px] border-[#C7A8B0] pl-1.5">{sec}</span>
                      <span>▼</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* 右下懸浮儲存與預覽 */}
              <div className="absolute right-2.5 bottom-2.5 flex gap-1.5">
                <span className="bg-emerald-700 text-white text-[8.5px] font-bold px-2.5 py-1 rounded-full shadow-md">
                  💾 儲存
                </span>
                <span
                  className="text-white text-[8.5px] font-bold px-2.5 py-1 rounded-full shadow-md"
                  style={{ backgroundColor: '#C7A8B0' }}
                >
                  👁️ 即時預覽
                </span>
              </div>
            </div>
          </div>

          {/* ==================== Slide 3：直式唯讀預覽模式（(範例) 東京 5 日） ==================== */}
          <div className="w-full shrink-0 snap-start px-7 pt-4 pb-3.5 flex justify-center">
            <div
              className="w-full max-w-[340px] rounded-[14px] overflow-hidden flex flex-col relative text-[9.5px]"
              style={{
                aspectRatio: '9 / 13.8',
                border: '1.5px solid #D9D8E8',
                background: 'linear-gradient(180deg, #ecebf5 0%, #f8f7fb 36%, #fcf9fa 72%, #f4eaec 100%)',
                boxShadow: '0 10px 26px rgba(145, 165, 190, 0.22)',
                color: '#414c5e',
              }}
            >
              {/* 頂部漸層標題列 */}
              <div
                className="px-2.5 py-1.5 flex items-center justify-between gap-1 text-white shrink-0"
                style={{
                  background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                  borderBottom: '2px solid #D9D8E8',
                }}
              >
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-[10px] font-bold truncate">
                    (範例) 東京 5 日風格隨身手冊
                  </span>
                  <span className="text-[7px] bg-black/25 border border-white/25 px-1.5 py-0.5 rounded-full shrink-0">
                    唯讀
                  </span>
                </div>
                <div className="flex gap-1 text-[7px] font-bold shrink-0">
                  <span className="bg-blue-600 px-1.5 py-0.5 rounded-[3px]">編輯</span>
                  <span className="bg-slate-800 px-1.5 py-0.5 rounded-[3px]">全展開</span>
                  <span className="bg-rose-600 px-1.5 py-0.5 rounded-[3px]">✕</span>
                </div>
              </div>

              {/* 無框純文字選單 */}
              <div className="px-2.5 pt-1.5 shrink-0">
                <div
                  className="flex gap-1 pb-1.5 overflow-hidden"
                  style={{ borderBottom: '1px solid #D9D8E8' }}
                >
                  {['基本', '航班', '飯店', '行程', '購物', '票券', '費用統計'].map((t, i) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded-[4px] text-[7.8px] font-semibold whitespace-nowrap border"
                      style={
                        i === 0
                          ? { backgroundColor: '#C7A8B0', color: '#fff', borderColor: '#C7A8B0' }
                          : { backgroundColor: '#fff', color: '#707d91', borderColor: '#D9D8E8' }
                      }
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              {/* 內容捲動區 */}
              <div className="flex-1 px-2.5 py-1.5 flex flex-col gap-1.5 overflow-hidden">
                {/* 雙欄拍立得 Hero */}
                <div
                  className="rounded-md p-2 grid grid-cols-[1.15fr_0.85fr] gap-2 items-center"
                  style={{
                    background: 'linear-gradient(135deg, #ffffff 0%, #f4f7fb 54%, #f4e6e8 100%)',
                    border: '1px solid #D9D8E8',
                    borderTop: '2.5px solid #91BADA',
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="text-[6.8px] font-bold tracking-[0.14em] mb-0.5"
                      style={{ color: '#6994b8' }}
                    >
                      PRINTEMPS JOURNAL
                    </div>
                    <div className="font-serif text-[11px] font-bold text-[#2d3748] leading-snug mb-0.5">
                      (範例) 東京 5 日風格隨身手冊
                    </div>
                    <div className="text-[7.3px] text-[#707d91] mb-1">
                      東京深秋漫步 ｜ 11/20 － 11/24
                    </div>
                    <div
                      className="text-[7px] leading-snug pl-1.5 py-0.5 pr-1"
                      style={{
                        borderLeft: '2px solid #C7A8B0',
                        background: 'rgba(216,192,192,0.22)',
                      }}
                    >
                      精選市區與近郊楓葉名所，附 Google Maps 導航。
                    </div>
                  </div>
                  <div className="bg-white p-[3px] pb-1.5 rounded-[3px] border border-[#D9D8E8]">
                    <img
                      src="https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=400&q=80"
                      alt="東京封面"
                      className="w-full h-16 object-cover rounded-[2px] block"
                    />
                    <div className="font-serif text-[7px] text-[#707d91] text-right mt-0.5">
                      2026.11.20 — 11.24
                    </div>
                  </div>
                </div>

                {/* 登機證航班 */}
                <div className="bg-white rounded-md overflow-hidden border border-[#D9D8E8]">
                  <div
                    className="px-2 py-1 flex justify-between text-white font-serif text-[8.2px] font-bold"
                    style={{
                      background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                      borderBottom: '1.5px solid #D9D8E8',
                    }}
                  >
                    <span>航班資訊 (2 段航程)</span>
                    <span>▲</span>
                  </div>
                  <div className="p-1.5">
                    <div
                      className="rounded-[5px] px-2 py-1.5 flex flex-col gap-0.5"
                      style={{
                        border: '1px solid #D9D8E8',
                        borderLeft: '2.5px solid #C7A8B0',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          <span
                            className="text-[7px] font-bold px-1.5 py-0.2 rounded-[3px]"
                            style={{
                              color: '#467499',
                              background: '#ebf3fa',
                              border: '1px solid #91BADA',
                            }}
                          >
                            去程航班
                          </span>
                          <strong className="text-[8px] text-[#2d3748]">JX800 星宇航空</strong>
                        </div>
                        <strong className="text-[8px] text-[#2d3748]">NT$ 8,200</strong>
                      </div>
                      <div className="text-[7.2px] font-bold" style={{ color: '#6994b8' }}>
                        2026/11/20(五) 08:30 &gt; 12:35
                      </div>
                      <div
                        className="flex items-center gap-1.5 pt-1 font-serif font-bold text-[8.5px] text-[#2d3748]"
                        style={{ borderTop: '1px solid #ece8ef' }}
                      >
                        <span>桃園機場 T1</span>
                        <span
                          className="flex-1 block"
                          style={{ borderTop: '1px dashed #A8B8C8' }}
                        />
                        <span style={{ color: '#C7A8B0', fontSize: '7px' }}>▸</span>
                        <span>成田機場 T2</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 無框紙感伴手禮表 */}
                <div className="bg-white rounded-md overflow-hidden border border-[#D9D8E8]">
                  <div
                    className="px-2 py-1 flex justify-between text-white font-serif text-[8.2px] font-bold"
                    style={{
                      background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                      borderBottom: '1.5px solid #D9D8E8',
                    }}
                  >
                    <span>必買伴手禮與採買清單 (3)</span>
                    <span>▲</span>
                  </div>
                  <div className="p-1.5">
                    <table className="w-full border-collapse text-[7.6px]">
                      <thead>
                        <tr
                          style={{
                            background: '#f1f0f7',
                            color: '#4a5568',
                            borderBottom: '1px solid #D9D8E8',
                          }}
                        >
                          <th className="text-left py-0.5 px-1">已購買請打勾</th>
                          <th className="text-left py-0.5 px-1">品項</th>
                          <th className="text-right py-0.5 px-1">金額</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ borderBottom: '1px solid #ece8ef' }}>
                          <td className="py-1 px-1">
                            <span
                              className="text-[7px] font-bold px-1.5 py-0.2 rounded-[3px]"
                              style={{
                                color: '#467499',
                                background: '#ebf3fa',
                                border: '1px solid #91BADA',
                              }}
                            >
                              ☑ 已購買
                            </span>
                          </td>
                          <td className="py-1 px-1 font-bold text-[#2d3748]">合利他命 EX Plus</td>
                          <td className="py-1 px-1 text-right font-bold">NT$ 500</td>
                        </tr>
                        <tr>
                          <td className="py-1 px-1">
                            <span
                              className="text-[7px] font-bold px-1.5 py-0.2 rounded-[3px]"
                              style={{
                                color: '#855764',
                                background: '#f6eaec',
                                border: '1px solid #C7A8B0',
                              }}
                            >
                              ☐ 未購買
                            </span>
                          </td>
                          <td className="py-1 px-1 font-bold text-[#2d3748]">NY Perfect Cheese</td>
                          <td className="py-1 px-1 text-right font-bold">NT$ 500</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 費用預算統計 */}
                <div className="bg-white rounded-md overflow-hidden border border-[#D9D8E8] flex-1">
                  <div
                    className="px-2 py-1 flex justify-between text-white font-serif text-[8.2px] font-bold"
                    style={{
                      background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                      borderBottom: '1.5px solid #D9D8E8',
                    }}
                  >
                    <span>費用預算統計</span>
                    <span>▲</span>
                  </div>
                  <div className="px-2 py-1.5 flex items-center gap-2.5">
                    <svg viewBox="0 0 100 100" width="42" height="42" className="shrink-0">
                      <circle
                        cx="50"
                        cy="50"
                        r="34"
                        fill="none"
                        stroke="#7ea8cc"
                        strokeWidth="18"
                        strokeDasharray="72 214"
                        transform="rotate(-90 50 50)"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="34"
                        fill="none"
                        stroke="#C7A8B0"
                        strokeWidth="18"
                        strokeDasharray="106 214"
                        strokeDashoffset="-72"
                        transform="rotate(-90 50 50)"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="34"
                        fill="none"
                        stroke="#91BADA"
                        strokeWidth="18"
                        strokeDasharray="14 214"
                        strokeDashoffset="-178"
                        transform="rotate(-90 50 50)"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="34"
                        fill="none"
                        stroke="#A8B8C8"
                        strokeWidth="18"
                        strokeDasharray="22 214"
                        strokeDashoffset="-192"
                        transform="rotate(-90 50 50)"
                      />
                    </svg>
                    <div className="text-[7.8px] leading-snug">
                      <div className="font-extrabold text-[#2d3748] text-[9.5px]">NT$ 47,200</div>
                      <div className="text-[#707d91]">航班 · 飯店 · 購物(NT$ 500) · 票券</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 底部 3 顆實機按鈕 */}
              <div
                className="bg-white px-2.5 py-1.5 grid grid-cols-3 gap-1.5 shrink-0"
                style={{ borderTop: '1px solid #D9D8E8' }}
              >
                <div className="text-center text-[8px] font-bold py-1 rounded-md text-white bg-[#c86d51]">
                  🔗 分享手冊
                </div>
                <div className="text-center text-[8px] font-bold py-1 rounded-md text-white bg-slate-700">
                  📄 下載 PDF
                </div>
                <div className="text-center text-[8px] font-bold py-1 rounded-md text-white bg-slate-800">
                  💾 下載網頁
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 輪播底部：頁碼點 ＋ 免登入試翻按鈕 */}
        <div
          className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
          style={{
            borderTop: '1px solid #ece8ef',
            backgroundColor: '#faf9fc',
          }}
        >
          <div className="inline-flex items-center gap-1.5">
            {SLIDE_LABELS.map((label, idx) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                onClick={() => goToSlide(idx)}
                className="h-2 rounded-full transition-all cursor-pointer border-0"
                style={{
                  width: currentSlide === idx ? '22px' : '8px',
                  backgroundColor: currentSlide === idx ? '#C7A8B0' : '#D9D8E8',
                }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenSamplePreview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold text-white transition-colors cursor-pointer"
            style={{ backgroundColor: '#C7A8B0' }}
          >
            <span>📖 免登入・先試翻東京範例手冊</span>
          </button>
        </div>
      </div>
    </section>
  );
};
