import React, { useState } from 'react';
import { useGuideStore } from '../../store/useGuideStore';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { MobileBottomSheet } from './MobileBottomSheet';

export const CouponManager: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const coupons = useGuideStore((s) => s.coupons);
  const addCoupon = useGuideStore((s) => s.addCoupon);
  const updateCoupon = useGuideStore((s) => s.updateCoupon);
  const deleteCoupon = useGuideStore((s) => s.deleteCoupon);
  const isMobile = useIsMobileViewport();
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);

  const editingCoupon = editingCouponId
    ? coupons.find((c) => c.id === editingCouponId) || null
    : null;

  const handleMobileAddCoupon = () => {
    const prevIds = new Set(coupons.map((c) => c.id));
    addCoupon();
    const nextList = useGuideStore.getState().coupons;
    const created = nextList.find((c) => !prevIds.has(c.id)) || nextList[nextList.length - 1];
    if (created) {
      setEditingCouponId(created.id);
    }
  };

  return (
    <details
      id="studio-sec-6"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-extras"
      className={`group rounded-lg overflow-hidden mb-2 transition-all duration-150 ${
        isActive
          ? 'bg-[#fffcf9] border-2 border-[#c86d51] ring-2 ring-[#c86d51]/25 shadow-md'
          : 'bg-white border border-[#dcd7d0] shadow-2xs'
      }`}
    >
      <summary
        onClick={(e) => {
          if (onToggleOpen) {
            e.preventDefault();
            onToggleOpen();
          }
        }}
        className={`list-none cursor-pointer select-none flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
          isActive
            ? 'bg-[#334155] text-[#fde68a]'
            : 'bg-[#475569] hover:bg-[#3b495c] text-[#f8fafc]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="text-[14px] leading-tight font-bold border-l-4 border-[#c86d51] pl-2 truncate">
            電子優惠券
          </div>
          {isActive && (
            <span title="目前編輯中" className="text-xs leading-none shrink-0">
              ✏️
            </span>
          )}
        </div>
        <span className="text-xs text-slate-300 font-semibold group-open:rotate-180 transition-transform shrink-0">
          ▼
        </span>
      </summary>

      <div className="p-2.5">
        {isMobile ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-extrabold text-slate-900">
                🎁 電子優惠券（{coupons.length}）
              </h3>
              <button
                type="button"
                onClick={handleMobileAddCoupon}
                className="px-3.5 py-2 rounded-xl bg-[#c86d51] text-white text-[13.5px] font-extrabold cursor-pointer shadow-xs"
              >
                ＋ 新增優惠券
              </button>
            </div>

            {coupons.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
                尚無電子優惠券，點擊右上「＋ 新增優惠券」建立。
              </div>
            ) : (
              <div className="space-y-2.5">
                {coupons.map((c, idx) => (
                  <div
                    key={c.id}
                    onClick={() => setEditingCouponId(c.id)}
                    className="bg-white border border-slate-200 border-l-4 border-l-[#c86d51] rounded-2xl p-4 shadow-xs cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-bold text-[#c86d51]">
                        🎁 優惠券 #{idx + 1}
                      </span>
                      <span className="text-[12.5px] font-bold text-[#4C94BC]">
                        點擊編輯 ›
                      </span>
                    </div>
                    <div className="text-[16px] font-extrabold text-slate-900">
                      {c.title?.trim() || '未命名優惠券'}
                    </div>
                    {c.desc?.trim() && (
                      <div className="text-[13.5px] text-slate-600 leading-relaxed">
                        {c.desc}
                      </div>
                    )}
                    {c.url?.trim() && (
                      <div className="text-[12px] text-sky-700 truncate">🔗 {c.url}</div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <MobileBottomSheet
              open={Boolean(editingCoupon)}
              title="🎁 編輯電子優惠券"
              subtitle={editingCoupon?.title?.trim() || '填寫完點擊右上「完成」'}
              onClose={() => setEditingCouponId(null)}
              onDelete={
                editingCoupon
                  ? () => {
                      const targetId = editingCoupon.id;
                      setEditingCouponId(null);
                      deleteCoupon(targetId);
                    }
                  : undefined
              }
              deleteLabel="🗑️ 刪除此優惠券"
            >
              {editingCoupon && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">優惠券名稱</label>
                    <input
                      type="text"
                      placeholder="例：🐧 唐吉訶德免稅優惠券"
                      value={editingCoupon.title}
                      onChange={(e) => updateCoupon(editingCoupon.id, { title: e.target.value })}
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">優惠券網址</label>
                    <input
                      type="text"
                      placeholder="例：https://..."
                      value={editingCoupon.url}
                      onChange={(e) => updateCoupon(editingCoupon.id, { url: e.target.value })}
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">折扣說明</label>
                    <textarea
                      rows={3}
                      placeholder="例：滿 10,000 日圓享 10% 免稅 + 5% OFF"
                      value={editingCoupon.desc}
                      onChange={(e) => updateCoupon(editingCoupon.id, { desc: e.target.value })}
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              )}
            </MobileBottomSheet>
          </div>
        ) : (
          <>
            <div id="couponsContainer" className="space-y-1.5 mb-1.5">
              {coupons.map((c, idx) => (
                <div
                  key={c.id}
                  className="border-[1.5px] border-[#e2ded9] bg-[#fcfbf9] rounded-lg p-2 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/45 focus-within:bg-white focus-within:shadow-sm"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-[#c86d51] text-[13px] leading-tight">
                      🎁 優惠券 #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteCoupon(c.id)}
                      className="bg-red-600 hover:bg-red-700 text-white px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
                    >
                      刪除
                    </button>
                  </div>

                  <div className="mb-1.5">
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      優惠券名稱：
                    </label>
                    <input
                      type="text"
                      placeholder="例：🐧 唐吉訶德免稅優惠券"
                      value={c.title}
                      onChange={(e) => updateCoupon(c.id, { title: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                    />
                  </div>

                  <div className="mb-1.5">
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      優惠券網址：
                    </label>
                    <input
                      type="text"
                      placeholder="例：https://..."
                      value={c.url}
                      onChange={(e) => updateCoupon(c.id, { url: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      折扣說明：
                    </label>
                    <textarea
                      rows={2}
                      placeholder="例：滿 10,000 日圓享 10% 免稅 + 5% OFF"
                      value={c.desc}
                      onChange={(e) => updateCoupon(c.id, { desc: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addCoupon}
              className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors"
            >
              + 新增優惠券
            </button>
          </>
        )}
      </div>
    </details>
  );
};
